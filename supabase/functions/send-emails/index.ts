import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createAdminClient } from "../_shared/admin.ts";
import { parseAudience } from "../_shared/audience.ts";
import {
  type ArrivedLetter,
  type DueEmail,
  type EmailSend,
  type EmailSettings,
  findDueEmails,
  type PastEntry,
} from "../_shared/dueEmails.ts";
import { renderEmail } from "../_shared/emailContent.ts";
import { sha256Hex } from "../_shared/hash.ts";
import { createResponder, getBearerToken, readJsonBody } from "../_shared/http.ts";
import { sendEmail, type SendResult } from "../_shared/resend.ts";
import { fetchAllRows } from "../_shared/rows.ts";

const { json } = createResponder("POST");

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
// Long enough to reach the next morning. Letters that arrived before that,
// such as before emails existed, don't get one.
const LETTER_WINDOW_MS = 36 * HOUR_MS;
// Resend's free plan: 100 a day, and a few a second.
const MAX_PER_RUN = 100;
const PAUSE_MS = 500;

type Page = (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>;

async function loadCandidates(admin: SupabaseClient, now: Date) {
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const yearAgo = new Date(now);
  yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
  // Two days either way covers every timezone.
  const around = (days: number) => new Date(yearAgo.getTime() + days * DAY_MS).toISOString();

  const letterPage: Page = (from, to) =>
    admin.from("future_letters").select("user_id, created_at, deliver_at")
      .is("opened_at", null).gt("deliver_at", ago(LETTER_WINDOW_MS)).lte("deliver_at", now.toISOString())
      .order("id").range(from, to);
  const entryPage: Page = (from, to) =>
    admin.from("journal_entries").select("user_id, timestamp_started")
      .eq("status", "published").gt("timestamp_started", around(-2)).lt("timestamp_started", around(2))
      .order("id").range(from, to);
  const sendPage: Page = (from, to) =>
    admin.from("email_sends").select("user_id, sent_on, kind, created_at")
      .gt("created_at", ago(3 * DAY_MS))
      .order("user_id").order("sent_on").range(from, to);

  const [letters, entries, sends] = await Promise.all([
    fetchAllRows<ArrivedLetter>(letterPage),
    fetchAllRows<PastEntry>(entryPage),
    fetchAllRows<EmailSend>(sendPage),
  ]);
  return { letters, entries, sends };
}

/** Each person's email settings, and the timezone they last wrote in. */
async function loadPeople(admin: SupabaseClient, userIds: string[]) {
  const settings = new Map<string, EmailSettings>();
  const timezones = new Map<string, string>();
  // One at a time: the app shares these database connections.
  for (const userId of userIds) {
    const { data: profile, error } = await admin.from("profiles")
      .select("email_letters, email_year_ago, email_token").eq("id", userId).maybeSingle();
    if (error) throw error;
    if (!profile || !(profile.email_letters || profile.email_year_ago)) continue;
    settings.set(userId, profile as EmailSettings);

    const { data: latest, error: timezoneError } = await admin.from("journal_entries")
      .select("timezone").eq("user_id", userId).not("timezone", "is", null)
      .order("timestamp_started", { ascending: false }).limit(1).maybeSingle();
    if (timezoneError) throw timezoneError;
    if (latest) timezones.set(userId, latest.timezone);
  }
  return { settings, timezones };
}

function send(apiKey: string, to: string, email: DueEmail, token: string, idempotencyKey: string): Promise<SendResult> {
  const query = new URLSearchParams({ kind: email.kind, token });
  return sendEmail(apiKey, {
    ...renderEmail(email, token),
    to,
    idempotencyKey,
    oneClickUnsubscribeUrl: `${Deno.env.get("SUPABASE_URL")}/functions/v1/unsubscribe?${query}`,
  });
}

/** One of each email to the people named in EMAIL_AUDIENCE, to see how they look. Their links don't unsubscribe anyone. */
async function sendSamples(apiKey: string, addresses: string[], now: Date) {
  const today = now.toISOString().slice(0, 10);
  const lastYear = `${now.getUTCFullYear() - 1}${today.slice(4)}`;
  const results: SendResult[] = [];
  for (const to of addresses) {
    for (const kind of ["letter", "year_ago"] as const) {
      const email = { userId: "sample", kind, today, writtenOn: [lastYear] };
      results.push(await send(apiKey, to, email, crypto.randomUUID(), crypto.randomUUID()));
    }
  }
  return results;
}

async function sendDueEmails(admin: SupabaseClient, apiKey: string, isInAudience: (address: string) => boolean, now: Date) {
  const candidates = await loadCandidates(admin, now);
  const userIds = [...new Set([...candidates.letters, ...candidates.entries].map((row) => row.user_id))];
  const { settings, timezones } = await loadPeople(admin, userIds);
  const due = findDueEmails({ now, ...candidates, settings, timezones });

  const counts = { due: due.length, sent: 0, rejected: 0, skipped: 0 };
  for (const email of due) {
    if (counts.sent >= MAX_PER_RUN) break;

    const { data, error } = await admin.auth.admin.getUserById(email.userId);
    const address = data?.user?.email;
    if (error || !address || !data.user.email_confirmed_at || !isInAudience(address)) {
      counts.skipped++;
      continue;
    }

    const { error: claimError } = await admin.from("email_sends")
      .insert({ user_id: email.userId, sent_on: email.today, kind: email.kind });
    // Most likely another run got there first.
    if (claimError) {
      counts.skipped++;
      continue;
    }

    const token = settings.get(email.userId)!.email_token;
    const result = await send(apiKey, address, email, token, `${email.userId}/${email.today}`);
    if (result === "unavailable") {
      const { error: releaseError } = await admin.from("email_sends").delete()
        .eq("user_id", email.userId).eq("sent_on", email.today);
      if (releaseError) console.error("Couldn't release an unsent email:", releaseError.message);
      return { ...counts, stopped: true };
    }
    counts[result]++;
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
  return { ...counts, stopped: false };
}

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("EMAIL_JOB_SECRET");
  const apiKey = Deno.env.get("RESEND_API_KEY");
  // Comparing hashes takes the same time however much of the secret is right.
  if (!secret || await sha256Hex(getBearerToken(req)) !== await sha256Hex(secret)) {
    return json({ error: "Not allowed" }, 401);
  }
  if (!apiKey) return json({ error: "RESEND_API_KEY isn't set" }, 500);

  try {
    const audience = parseAudience(Deno.env.get("EMAIL_AUDIENCE"));
    const now = new Date();
    if ((await readJsonBody(req)).sample === true) {
      return json({ samples: await sendSamples(apiKey, audience.addresses, now) });
    }
    const result = await sendDueEmails(createAdminClient(), apiKey, audience.includes, now);
    console.log("send-emails:", JSON.stringify(result));
    return json(result);
  } catch (error) {
    console.error("send-emails error:", error);
    return json({ error: "Failed to send emails" }, 500);
  }
});
