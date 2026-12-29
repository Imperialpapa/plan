import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db";
import { lockedCopies, user, vaults } from "./db/schema";
import { digestOf, secretSchema, setLoginSecret } from "./password";
import type { Recovery } from "./share/crypto";
import { protectedKeySchema, recoverySchema } from "./vault";

/*
 * The recovery link is made on a device and the person keeps it, so the server
 * never sees it. It has what the link needs to open the copy, and a digest of
 * a secret by which it recognizes someone who has the link.
 *
 * `seen` is the protected key the device worked from. If that isn't the
 * current one any more, the password has changed since.
 */

export const keepSchema = z.object({
  seen: protectedKeySchema,
  hash: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
  recovery: recoverySchema,
});

/** Takes the place of the link before. False when the device has to catch up first. */
export async function keepRecovery(
  db: Db,
  userId: string,
  { seen, hash, recovery }: z.output<typeof keepSchema>,
): Promise<boolean> {
  const kept = await db
    .update(vaults)
    .set({ recoveryHash: hash, recovery })
    .where(and(eq(vaults.userId, userId), eq(vaults.protectedKey, seen)))
    .returning({ version: vaults.version });
  return kept.length > 0;
}

export const dropRecovery = (db: Db, userId: string) =>
  db.update(vaults).set({ recoveryHash: null, recovery: null }).where(eq(vaults.userId, userId));

export type FoundByLink =
  | { userId: string; email: string; protectedKey: string; recovery: Recovery }
  /** The password was reset by mail since. The link opens the copy from before, on a device that is logged in. */
  | { userId: string; email: string; isLocked: true };

/** What the link belongs to, or null when there is a newer one or none any more. */
export async function findByLink(db: Db, secret: string): Promise<FoundByLink | null> {
  const hash = digestOf(secret);
  const person = { userId: user.id, email: user.email };
  const [current] = await db
    .select({ ...person, protectedKey: vaults.protectedKey, recovery: vaults.recovery })
    .from(vaults)
    .innerJoin(user, eq(user.id, vaults.userId))
    .where(eq(vaults.recoveryHash, hash));
  if (current?.recovery) return { ...current, recovery: current.recovery };
  const [locked] = await db
    .select(person)
    .from(lockedCopies)
    .innerJoin(user, eq(user.id, lockedCopies.userId))
    .where(eq(lockedCopies.recoveryHash, hash));
  return locked ? { ...locked, isLocked: true } : null;
}

export const recoverSchema = z.object({
  secret: secretSchema,
  seen: protectedKeySchema,
  protectedKey: protectedKeySchema,
  loginSecret: secretSchema,
});

/** Sets a new password for someone with the link. False when the device has to look again first. */
export const recover = (db: Db, { secret, seen, protectedKey, loginSecret }: z.output<typeof recoverSchema>): Promise<boolean> =>
  db.transaction(async (tx) => {
    const [found] = await tx
      .update(vaults)
      .set({ protectedKey })
      .where(and(eq(vaults.recoveryHash, digestOf(secret)), eq(vaults.protectedKey, seen)))
      .returning({ userId: vaults.userId });
    return found !== undefined && setLoginSecret(tx, found.userId, loginSecret);
  });
