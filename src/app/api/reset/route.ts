import { ipAddress } from "@vercel/functions";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { createAttemptCounter } from "@/lib/attempts";
import { getDb } from "@/lib/db";
import { user } from "@/lib/db/schema";
import { LOCALES } from "@/lib/i18n/config";
import { canSendMail, sendResetLink } from "@/lib/mail";
import { createResetToken, resetPassword, secretSchema } from "@/lib/password";
import { answer, guarded } from "@/lib/respond";

/* A new password for someone who forgot theirs and has no recovery link: a link by mail, and what it is used for. */

const HOUR = 60 * 60;

/**
 * Where the link leads. Not simply where the request came in: whoever sends
 * one can name any address, and the mail would lead there.
 */
function siteAddress(request: Request): string {
  const { BETTER_AUTH_URL, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
  if (BETTER_AUTH_URL) return BETTER_AUTH_URL.replace(/\/$/, "");
  if (VERCEL_PROJECT_PRODUCTION_URL) return `https://${VERCEL_PROJECT_PRODUCTION_URL}`;
  const { hostname, origin } = new URL(request.url);
  if (hostname === "localhost") return origin;
  throw new Error("BETTER_AUTH_URL is not set, so there is no address to put in a mail.");
}

const askSchema = z.object({ email: z.email().max(254), locale: z.enum(LOCALES) });

/** Answers the same way when nobody has an account with that email. */
export const POST = guarded(async (request) => {
  const input = askSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return answer({}, 400);
  const site = siteAddress(request);
  if (!canSendMail()) {
    console.error(`MAIL_USER and MAIL_PASSWORD are not set, so no mail was sent. Its link would lead to ${site}`);
    return answer({ code: "MAIL_FAILED" }, 503);
  }

  const db = await getDb();
  const attempts = createAttemptCounter(db, process.env.BETTER_AUTH_SECRET ?? "");
  const isAllowed = async (what: string, max: number) => (await attempts.consume(what, { window: HOUR, max })).allowed;
  if (!(await isAllowed(`reset from ${ipAddress(request) ?? "unknown"}`, 10))) return answer({}, 429);

  const [person] = await db.select().from(user).where(eq(user.email, input.data.email.toLowerCase()));
  if (!person) return answer({});
  // Keeps one person's mailbox from being flooded, and the whole app within what a mail account may send.
  if (!(await isAllowed(`reset for ${person.id}`, 3)) || !(await isAllowed("reset", 50))) return answer({}, 429);

  const token = await createResetToken(db, person.id);
  // What follows the "#" stays on the device that opens the link. The email is needed to make the login from the password.
  const link = `${site}/reset#${token}.${Buffer.from(person.email).toString("base64url")}`;
  try {
    await sendResetLink(person.email, link, input.data.locale);
  } catch (error) {
    console.error((error as Error).message);
    return answer({ code: "MAIL_FAILED" }, 503);
  }
  return answer({});
});

export const PUT = guarded(async (request) => {
  const schema = z.object({ token: z.string().max(100), loginSecret: secretSchema });
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return answer({}, 400);
  return (await resetPassword(await getDb(), input.data.token, input.data.loginSecret)) ? answer({}) : answer({}, 410);
});
