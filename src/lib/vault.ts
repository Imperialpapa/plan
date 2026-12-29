import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db";
import { lockedCopies, vaults } from "./db/schema";
import { secretSchema, setLoginSecret } from "./password";
import type { Recovery } from "./share/crypto";

/** About a megabyte once unpacked from text, which is many thousands of goals. */
const DATA_MAX = 1_500_000;
const base64 = (max: number) => z.string().max(max).regex(/^[A-Za-z0-9+/]+={0,2}$/);

export const protectedKeySchema = base64(200);
export const recoverySchema = z.object({
  point: z.string().regex(/^[\w-]{43}\.[\w-]{43}$/),
  proof: base64(300),
  key: z.string().max(300).regex(/^[\w-]{43}\.[\w-]{43}:[A-Za-z0-9+/]+={0,2}$/),
}) satisfies z.ZodType<Recovery>;

/** What a device sends: `base` is the version it changed, 0 when there was none yet. */
export const vaultInputSchema = z.object({
  base: z.number().int().min(0).max(2_000_000_000),
  protectedKey: protectedKeySchema,
  data: base64(DATA_MAX),
});

/** The same under a new key, because the person has a new password. */
export const newKeyInputSchema = vaultInputSchema.extend({
  /** What the recovery link needs to open this one, if there is a link. */
  recovery: recoverySchema.nullable(),
  /** Set when the password changes in the same step. After a reset by mail it has changed already. */
  loginSecret: secretSchema.nullable(),
  /** The device can't open the copy there is. It is set aside for the earlier password. */
  setsAside: z.boolean(),
});

export type VaultAnswer = {
  version: number;
  protectedKey?: string;
  data?: string;
  recovery?: Recovery;
  /** How many copies wait for an earlier password. */
  locked?: number;
  /** The version it started over with, after a copy that nobody could open. */
  firstVersion?: number;
};

/** The person's shared copy. Without the contents when the device already has version `since`. */
export async function readVault(db: Db, userId: string, since: number): Promise<VaultAnswer> {
  const isNews = sql`${vaults.version} <> ${since}`;
  const [row] = await db
    .select({
      version: vaults.version,
      protectedKey: sql<string | null>`case when ${isNews} then ${vaults.protectedKey} end`,
      data: sql<string | null>`case when ${isNews} then ${vaults.data} end`,
      recovery: vaults.recovery,
      firstVersion: vaults.firstVersion,
      locked: db.$count(lockedCopies, eq(lockedCopies.userId, userId)),
    })
    .from(vaults)
    .where(eq(vaults.userId, userId));
  if (!row) return { version: 0 };
  const { version, protectedKey, data, recovery, firstVersion, locked } = row;
  return {
    version,
    ...(protectedKey && data ? { protectedKey, data } : {}),
    ...(recovery ? { recovery } : {}),
    ...(locked ? { locked } : {}),
    ...(firstVersion > 1 ? { firstVersion } : {}),
  };
}

/** Stores a new version. Null when another device was faster, and this one has to catch up first. */
export async function writeVault(
  db: Db,
  userId: string,
  { base, protectedKey, data }: z.output<typeof vaultInputSchema>,
): Promise<number | null> {
  const version = base + 1;
  const [row] =
    base === 0
      ? await db
          .insert(vaults)
          .values({ userId, version, protectedKey, data })
          .onConflictDoNothing()
          .returning({ version: vaults.version })
      : await db
          .update(vaults)
          .set({ version, data })
          .where(and(eq(vaults.userId, userId), eq(vaults.version, base)))
          .returning({ version: vaults.version });
  return row?.version ?? null;
}

/**
 * Puts the copy under a new key. Everything that belongs together changes in
 * one step, so the password always opens the copy, whatever fails. Null when
 * the device has to catch up first. `sessionId` is the one that stays logged in.
 */
export const replaceVault = (
  db: Db,
  userId: string,
  sessionId: string,
  { base, protectedKey, data, recovery, loginSecret, setsAside }: z.output<typeof newKeyInputSchema>,
): Promise<number | null> =>
  db.transaction(async (tx) => {
    const [old] = await tx.select().from(vaults).where(eq(vaults.userId, userId)).for("update");
    // Another device may also have made or dropped the link. Then what this one sent for it is out of date.
    const isCurrent = setsAside || old?.recovery?.point === recovery?.point;
    if ((old?.version ?? 0) !== base || !isCurrent) return null;

    const version = base + 1;
    if (!old) {
      const [row] = await tx
        .insert(vaults)
        .values({ userId, version, protectedKey, data })
        .onConflictDoNothing()
        .returning({ version: vaults.version });
      if (!row) return null;
    } else if (setsAside) {
      await tx.insert(lockedCopies).values({
        ...{ userId, version: old.version, protectedKey: old.protectedKey, data: old.data },
        ...{ recoveryHash: old.recoveryHash, recovery: old.recovery },
      });
      await tx
        .update(vaults)
        .set({ version, protectedKey, data, recoveryHash: null, recovery: null, firstVersion: version })
        .where(eq(vaults.userId, userId));
    } else {
      await tx.update(vaults).set({ version, protectedKey, data, recovery }).where(eq(vaults.userId, userId));
    }
    if (loginSecret && !(await setLoginSecret(tx, userId, loginSecret, sessionId))) {
      throw new Error("There is no login to change.");
    }
    return version;
  });

/* ---- Copies that wait for an earlier password ---- */

export const listLocked = (db: Db, userId: string) =>
  db
    .select({
      id: lockedCopies.id,
      version: lockedCopies.version,
      protectedKey: lockedCopies.protectedKey,
      recovery: lockedCopies.recovery,
    })
    .from(lockedCopies)
    .where(eq(lockedCopies.userId, userId))
    .orderBy(lockedCopies.lockedAt);

const isLocked = (userId: string, id: string) => and(eq(lockedCopies.userId, userId), eq(lockedCopies.id, id));

export async function readLocked(db: Db, userId: string, id: string): Promise<string | null> {
  const [row] = await db.select({ data: lockedCopies.data }).from(lockedCopies).where(isLocked(userId, id));
  return row?.data ?? null;
}

export const deleteLocked = (db: Db, userId: string, id: string) => db.delete(lockedCopies).where(isLocked(userId, id));
