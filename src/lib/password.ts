import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, eq, gt, like, lt, ne } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db";
import { account, session, verification } from "./db/schema";

/** What a device sends in place of a password or a recovery link, see lib/share/crypto: 32 bytes as text. */
export const secretSchema = z.string().regex(/^[A-Za-z0-9+/]{43}=$/);

/** Random secrets are stored like this, so that nobody can use what is in the database. */
export const digestOf = (secret: string) => createHash("sha256").update(secret).digest("base64");

/**
 * Changes what the person logs in with. Every device has to log in again,
 * except the one with the session `keep`. False when the account is gone.
 */
export async function setLoginSecret(db: Db, userId: string, loginSecret: string, keep?: string): Promise<boolean> {
  const password = await hashPassword(loginSecret);
  const changed = await db
    .update(account)
    .set({ password })
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .returning({ id: account.id });
  await db.delete(session).where(and(eq(session.userId, userId), keep ? ne(session.id, keep) : undefined));
  await dropResetTokens(db, userId);
  return changed.length > 0;
}

/* ---- Resetting it by mail ---- */

const RESET = "reset/";
const RESET_MS = 60 * 60 * 1000;

/** The secret in the link that is sent to the person. It works once, and for an hour. */
export async function createResetToken(db: Db, userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.delete(verification).where(lt(verification.expiresAt, new Date()));
  await db.insert(verification).values({
    id: randomUUID(),
    identifier: RESET + digestOf(token),
    value: userId,
    expiresAt: new Date(Date.now() + RESET_MS),
  });
  return token;
}

/** Links that were sent before stop working. */
export const dropResetTokens = (db: Db, userId: string) =>
  db.delete(verification).where(and(eq(verification.value, userId), like(verification.identifier, `${RESET}%`)));

/** False when the link ran out, was used before or never existed. */
export const resetPassword = (db: Db, token: string, loginSecret: string): Promise<boolean> =>
  db.transaction(async (tx) => {
    const [found] = await tx
      .delete(verification)
      .where(and(eq(verification.identifier, RESET + digestOf(token)), gt(verification.expiresAt, new Date())))
      .returning({ userId: verification.value });
    return found !== undefined && setLoginSecret(tx, found.userId, loginSecret);
  });
