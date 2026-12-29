import "server-only";
import { getI18nFor, type Locale } from "./i18n";

/** Whether the app can offer to send mail. The pages ask this while they are being built. */
export const canSendMail = () => Boolean(process.env.MAIL_USER && process.env.MAIL_PASSWORD);

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const paragraph = (text: string) => `<p style="margin:0 0 16px">${escape(text)}</p>`;
const button = (label: string, link: string) =>
  `<p style="margin:0 0 24px"><a href="${escape(link)}" style="display:inline-block;padding:12px 20px;border-radius:6px;background:#17352f;color:#ffffff;text-decoration:none">${escape(label)}</a></p>`;

/** Sends the link for a new password, by default through Gmail. Fails without naming the address, which goes to the log. */
export async function sendResetLink(address: string, link: string, locale: Locale): Promise<void> {
  const { t } = getI18nFor(locale);
  const words = t.resetMail;
  const { MAIL_USER = "", MAIL_PASSWORD = "", MAIL_HOST = "smtp.gmail.com", MAIL_PORT = "465" } = process.env;
  const { createTransport } = await import("nodemailer");
  const transport = createTransport({
    host: MAIL_HOST,
    port: Number(MAIL_PORT),
    secure: MAIL_PORT === "465",
    // Only a test server on the same machine may get the password without encryption.
    requireTLS: MAIL_HOST !== "localhost",
    // Google shows app passwords in groups of four letters.
    auth: { user: MAIL_USER, pass: MAIL_PASSWORD.replaceAll(" ", "") },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  try {
    await transport.sendMail({
      from: { name: t.appName, address: MAIL_USER },
      to: { name: "", address },
      subject: words.subject,
      text: [words.open, link, ...words.after].join("\n\n"),
      html: `<div lang="${locale}" style="max-width:480px;font:16px/1.6 sans-serif;color:#17352f">${paragraph(words.open)}${button(words.button, link)}${words.after.map(paragraph).join("")}</div>`,
      headers: { "Auto-Submitted": "auto-generated" },
    });
  } catch (error) {
    const { code = "unknown", responseCode = "" } = error as { code?: string; responseCode?: number };
    throw new Error(`The mail server didn't take the mail: ${code} ${responseCode}`.trim());
  }
}
