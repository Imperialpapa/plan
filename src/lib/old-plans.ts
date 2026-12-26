import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "./db";
import { checkins, goals, user } from "./db/schema";
import type { StoredGoal } from "./device/goals";

/**
 * Until December 2026 the plans were kept on the server, readable. This hands
 * them to the person's device, in the form the device keeps them in.
 */
export async function readOldPlans(db: Db, userId: string): Promise<StoredGoal[]> {
  const [goalRows, checkinRows] = await Promise.all([
    db.select().from(goals).where(eq(goals.userId, userId)),
    db.select().from(checkins).where(eq(checkins.userId, userId)),
  ]);
  const byId = new Map<string, StoredGoal>();
  for (const { id, kind, title, note, parentId, createdAt, updatedAt, ...row } of goalRows) {
    const { startDate, endDate, repeatDays, metric, target, unit, closedOn } = row;
    byId.set(id, {
      ...{ id, kind, title, note, parentId, startDate, endDate, repeatDays, metric, target, unit, closedOn },
      createdAt: createdAt.getTime(),
      changedAt: updatedAt.getTime(),
      logs: {},
      isShared: null,
    });
  }
  for (const { goalId, date, amount, updatedAt } of checkinRows) {
    const goal = byId.get(goalId);
    if (goal) goal.logs[date] = { amount, at: updatedAt.getTime() };
  }
  return [...byId.values()];
}

/** Accounts from that time have a name. Since then the app doesn't ask for one, see lib/auth. */
export const isOldAccount = ({ name }: { name: string }) => name !== "";

export const hasAccount = async (db: Db, userId: string) => (await db.$count(user, eq(user.id, userId))) > 0;
