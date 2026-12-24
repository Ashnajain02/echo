import type { EmailContent } from "./emailContent.ts";

const FROM = "Echo <hello@notification.echo-entries.com>";
// The sending address can't receive email.
const REPLY_TO = "ashnajain02@gmail.com";
const TIMEOUT_MS = 10_000;

/**
 * - `rejected`: this one email can't be sent, and trying again won't help.
 * - `unavailable`: Resend is down, over its limit, or refusing our key, so the
 *   rest would fail too. Try again later.
 */
export type SendResult = "sent" | "rejected" | "unavailable";

interface Message extends EmailContent {
  to: string;
  /** Resend sends one email per key, however often it's asked within a day. */
  idempotencyKey: string;
  /** Where Gmail and others send a POST when someone presses their own Unsubscribe button. */
  oneClickUnsubscribeUrl: string;
}

export async function sendEmail(
  apiKey: string,
  { to, subject, html, text, idempotencyKey, oneClickUnsubscribeUrl }: Message,
): Promise<SendResult> {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        reply_to: REPLY_TO,
        subject,
        html,
        text,
        headers: {
          "List-Unsubscribe": `<${oneClickUnsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return "sent";

    // Only the error's name: its message can repeat the address.
    const { name } = await response.json().catch(() => ({ name: "unknown" }));
    console.error(`Resend refused an email: ${response.status} ${name}`);
    // The key was already used, so an earlier try got through.
    if (response.status === 409) return name === "concurrent_idempotent_requests" ? "unavailable" : "sent";
    return response.status === 400 || response.status === 422 ? "rejected" : "unavailable";
  } catch (error) {
    console.error("Couldn't reach Resend:", error instanceof Error ? error.name : "unknown error");
    return "unavailable";
  }
}
