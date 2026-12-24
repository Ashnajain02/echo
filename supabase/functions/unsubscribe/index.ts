import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createAdminClient } from "../_shared/admin.ts";
import { EMAIL_SETTING } from "../_shared/dueEmails.ts";
import { createResponder, readJsonBody } from "../_shared/http.ts";

const { preflight, json } = createResponder("POST");

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Turns off one kind of email, for whoever holds the token from that email.
 * Our own page sends the details as JSON; mail apps' Unsubscribe buttons POST
 * to the address in the email's headers, which has them in the query. Never on
 * GET, because mail scanners open every link.
 */
serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const query = new URL(req.url).searchParams;
  const body = await readJsonBody(req);
  const kind = query.get("kind") ?? body.kind;
  const token = query.get("token") ?? body.token;
  if ((kind !== "letter" && kind !== "year_ago") || typeof token !== "string" || !UUID.test(token)) {
    return json({ error: "This link isn't complete." }, 400);
  }

  try {
    const { data, error } = await createAdminClient()
      .from("profiles")
      .update({ [EMAIL_SETTING[kind]]: false })
      .eq("email_token", token)
      .select("id");
    if (error) throw error;
    if (data.length === 0) return json({ error: "This link doesn't match an account." }, 404);
    return json({ ok: true });
  } catch (error) {
    console.error("unsubscribe error:", error);
    return json({ error: "Failed to turn off emails" }, 500);
  }
});
