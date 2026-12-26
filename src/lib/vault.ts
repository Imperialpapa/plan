import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db";
import { vaults } from "./db/schema";

/** About a megabyte once unpacked from text, which is many thousands of goals. */
const DATA_MAX = 1_500_000;
const base64 = (max: number) => z.string().max(max).regex(/^[A-Za-z0-9+/]+={0,2}$/);

/** What a device sends: `base` is the version it changed, 0 when there was none yet. */
export const vaultInputSchema = z.object({
  base: z.number().int().min(0).max(2_000_000_000),
  protectedKey: base64(200),
  data: base64(DATA_MAX),
});

export type VaultAnswer = { version: number; protectedKey?: string; data?: string };

/** The person's shared copy. Without the contents when the device already has version `since`. */
export async function readVault(db: Db, userId: string, since: number): Promise<VaultAnswer> {
  const isNews = sql`${vaults.version} <> ${since}`;
  const [row] = await db
    .select({
      version: vaults.version,
      protectedKey: sql<string | null>`case when ${isNews} then ${vaults.protectedKey} end`,
      data: sql<string | null>`case when ${isNews} then ${vaults.data} end`,
    })
    .from(vaults)
    .where(eq(vaults.userId, userId));
  if (!row) return { version: 0 };
  const { version, protectedKey, data } = row;
  return protectedKey && data ? { version, protectedKey, data } : { version };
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
