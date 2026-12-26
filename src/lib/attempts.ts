import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import type { BetterAuthOptions } from "better-auth";
import { eq, lt, sql } from "drizzle-orm";
import type { Db } from "./db";
import { rateLimit } from "./db/schema";

type AttemptCounter = NonNullable<NonNullable<BetterAuthOptions["rateLimit"]>["customStorage"]>;

const HOUR_MS = 60 * 60 * 1000;

/**
 * Counts how often someone tried to log in, so passwords can't be guessed one
 * after another. The counters live in the database because every server
 * instance has to share them. They are kept under a scrambled address: without
 * the server's secret nobody can tell which address it was. Old ones go away
 * as new ones come in.
 */
export function createAttemptCounter(db: Db, secret: string): AttemptCounter {
  return {
    async consume(address, { window, max }) {
      const key = createHmac("sha256", secret).update(address).digest("base64url");
      const now = Date.now();
      const isOver = sql`${rateLimit.lastRequest} <= ${now - window * 1000}`;
      // One statement, so attempts made at the same moment are all counted.
      const [counted] = await db
        .insert(rateLimit)
        .values({ id: randomUUID(), key, count: 1, lastRequest: now })
        .onConflictDoUpdate({
          target: rateLimit.key,
          set: { count: sql`case when ${isOver} then 1 else ${rateLimit.count} + 1 end`, lastRequest: now },
          setWhere: sql`${isOver} or ${rateLimit.count} < ${max}`,
        })
        .returning({ count: rateLimit.count });

      if (counted) {
        if (counted.count === 1) await db.delete(rateLimit).where(lt(rateLimit.lastRequest, now - HOUR_MS));
        return { allowed: true, retryAfter: null };
      }
      const [last] = await db.select({ at: rateLimit.lastRequest }).from(rateLimit).where(eq(rateLimit.key, key));
      return { allowed: false, retryAfter: Math.max(1, Math.ceil(((last?.at ?? now) + window * 1000 - now) / 1000)) };
    },
  };
}
