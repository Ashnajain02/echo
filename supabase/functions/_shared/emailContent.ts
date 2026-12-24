import type { DueEmail, EmailKind } from "./dueEmails.ts";

const SITE_URL = "https://www.echo-entries.com";

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

interface Words {
  subject: string;
  /** Shown after the subject in the inbox. */
  preview: string;
  paragraphs: string[];
  button: { label: string; url: string };
  reason: string;
}

/** "June 20, 2026", from YYYY-MM-DD. */
const formatDate = (date: string): string =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

// Says when something was written and never what it says: letters and entries
// are encrypted, and this server can't read them.
const WORDS: Record<EmailKind, (email: DueEmail) => Words> = {
  letter: ({ writtenOn }) => {
    // Goes to the journal, by way of signing in if needed.
    const url = `${SITE_URL}/auth`;
    const reason = "You're getting this because you wrote a letter in Echo.";
    if (writtenOn.length > 1) {
      return {
        subject: `${writtenOn.length} letters from you have arrived`,
        preview: "They're still sealed, waiting for you in Echo.",
        paragraphs: [
          `You once sealed ${writtenOn.length} letters to your future self. They've just arrived.`,
          "They're still sealed, waiting for you in Echo.",
        ],
        button: { label: "Open your letters", url },
        reason,
      };
    }
    const date = formatDate(writtenOn[0]);
    return {
      subject: "A letter from you has arrived",
      preview: `You wrote it on ${date}.`,
      paragraphs: [
        `On ${date}, you sealed a letter to your future self. It has just arrived.`,
        "It's still sealed, waiting for you in Echo.",
      ],
      button: { label: "Open your letter", url },
      reason,
    };
  },
  year_ago: ({ today, writtenOn }) => ({
    subject: "A year ago today, you wrote something",
    preview: `Your entry from ${formatDate(writtenOn[0])}.`,
    paragraphs: [
      "You wrote in your journal on this day last year. If you have a minute, go back and see what was on your mind.",
    ],
    // With the date, so the link still works if the email is opened tomorrow.
    button: { label: "Read your entry", url: `${SITE_URL}/memories?day=${today}` },
    reason: "You're getting this because you have an Echo journal.",
  }),
};

/** The token goes after `#`, which browsers don't send to servers and our analytics removes. */
const unsubscribePage = (kind: EmailKind, token: string) => `${SITE_URL}/unsubscribe#kind=${kind}&token=${token}`;

export function renderEmail(email: DueEmail, token: string): EmailContent {
  const { subject, preview, paragraphs, button, reason } = WORDS[email.kind](email);
  const unsubscribeUrl = unsubscribePage(email.kind, token);

  const text = [
    "Hi,",
    ...paragraphs,
    `${button.label}: ${button.url}`,
    "Echo",
    `--\n${reason}\nTurn off these emails: ${unsubscribeUrl}`,
  ].join("\n\n");

  // Colors are the site's day and evening ones (src/index.css). Nothing here
  // comes from a user, so nothing needs escaping except the & in the link.
  const paragraph = (words: string) => `<p style="margin:0 0 18px">${words}</p>`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${subject}</title>
<style>
@media (prefers-color-scheme: dark) {
  .page { background: #1d1a16 !important; }
  .card { background: #27221b !important; border-color: #4a4339 !important; }
  .words { color: #ece4da !important; }
  .details, .details a { color: #b0a59b !important; }
  .button { background: #c4aa85 !important; color: #1d1a16 !important; }
}
</style>
</head>
<body class="page" style="margin:0;padding:0;background:#f8f6f2">
<div style="display:none;max-height:0;overflow:hidden">${preview}</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f6f2">
<tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px">
<tr><td align="center" style="padding-bottom:24px">
<img src="${SITE_URL}/icon-192.png" width="48" height="48" alt="Echo" style="display:block;border:0">
</td></tr>
<tr><td class="card words" style="background:#fdfcfa;border:1px solid #d6cfc1;border-radius:10px;padding:36px 32px;color:#211c17;font:16px/1.6 Inter,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif">
<h1 style="margin:0 0 22px;font:500 28px/1.25 'Cormorant Garamond',Georgia,serif">${subject}</h1>
${paragraph("Hi,")}
${paragraphs.map(paragraph).join("\n")}
<p style="margin:28px 0 28px"><a class="button" href="${button.url}" style="display:inline-block;background:#745a3e;color:#fbf8f3;text-decoration:none;border-radius:999px;padding:12px 26px;font-weight:500">${button.label}</a></p>
<p style="margin:0">Echo</p>
</td></tr>
<tr><td class="details" align="center" style="padding:22px 16px 0;color:#655c53;font:13px/1.6 Inter,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif">
${reason}<br><a href="${unsubscribeUrl.replace(/&/g, "&amp;")}" style="color:#655c53">Turn off these emails</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  return { subject, html, text };
}
