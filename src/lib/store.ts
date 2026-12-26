/**
 * Every read and write of plan data. Each function takes the signed-in
 * person's id and filters by it, so a goal id from someone else's account
 * behaves exactly like one that does not exist.
 */
import { and, eq, sql } from "drizzle-orm";
import { minDate } from "./dates";
import type { Db } from "./db";
import { checkins, goals } from "./db/schema";
import type { GoalInput } from "./goal-input";
import { canContain, carryOverDate, type Checkin, type Goal, isOnDay, isRepeating } from "./plan";

const goalColumns = {
  id: goals.id,
  kind: goals.kind,
  title: goals.title,
  note: goals.note,
  parentId: goals.parentId,
  startDate: goals.startDate,
  endDate: goals.endDate,
  repeatDays: goals.repeatDays,
  metric: goals.metric,
  target: goals.target,
  unit: goals.unit,
  closedOn: goals.closedOn,
};

const owned = (userId: string, goalId: string) => and(eq(goals.id, goalId), eq(goals.userId, userId));

export async function loadGoals(db: Db, userId: string): Promise<{ goals: Goal[]; checkins: Checkin[] }> {
  const [goalRows, checkinRows] = await Promise.all([
    db.select(goalColumns).from(goals).where(eq(goals.userId, userId)).orderBy(goals.endDate, goals.createdAt),
    db
      .select({ goalId: checkins.goalId, date: checkins.date, amount: checkins.amount })
      .from(checkins)
      .where(eq(checkins.userId, userId)),
  ]);
  return { goals: goalRows, checkins: checkinRows };
}

async function findGoal(db: Db, userId: string, goalId: string): Promise<Goal | undefined> {
  const [row] = await db.select(goalColumns).from(goals).where(owned(userId, goalId));
  return row;
}

/** The parent must be the person's own and rank above the goal. */
async function isValidParent(db: Db, userId: string, input: GoalInput, goalId?: string) {
  if (!input.parentId) return true;
  if (input.parentId === goalId) return false;
  const parent = await findGoal(db, userId, input.parentId);
  return parent !== undefined && canContain(parent.kind, input.kind);
}

type SaveResult = { ok: true; id: string } | { ok: false; reason: "parent" | "notFound" | "locked" };

export async function createGoal(db: Db, userId: string, input: GoalInput): Promise<SaveResult> {
  if (!(await isValidParent(db, userId, input))) return { ok: false, reason: "parent" };
  const [row] = await db
    .insert(goals)
    .values({ ...input, userId })
    .returning({ id: goals.id });
  return { ok: true, id: row.id };
}

export async function updateGoal(db: Db, userId: string, goalId: string, input: GoalInput): Promise<SaveResult> {
  const current = await findGoal(db, userId, goalId);
  if (!current || current.kind !== input.kind) return { ok: false, reason: "notFound" };
  if (!(await isValidParent(db, userId, input, goalId))) return { ok: false, reason: "parent" };

  // What a log means depends on these two, so they are fixed once there is one.
  const changesMeaning = current.metric !== input.metric || isRepeating(current) !== input.repeatDays > 0;
  if (changesMeaning && (await hasCheckins(db, goalId))) return { ok: false, reason: "locked" };

  await db.update(goals).set(input).where(owned(userId, goalId));
  return { ok: true, id: goalId };
}

export async function hasCheckins(db: Db, goalId: string): Promise<boolean> {
  const rows = await db.select({ id: checkins.id }).from(checkins).where(eq(checkins.goalId, goalId)).limit(1);
  return rows.length > 0;
}

export async function deleteGoal(db: Db, userId: string, goalId: string): Promise<void> {
  await db.delete(goals).where(owned(userId, goalId));
}

export async function setClosed(db: Db, userId: string, goalId: string, closedOn: string | null): Promise<void> {
  await db.update(goals).set({ closedOn }).where(owned(userId, goalId));
}

/** Moves an unfinished goal's last day into the current day, month or year. */
export async function carryOver(db: Db, userId: string, goalId: string, today: string): Promise<void> {
  const goal = await findGoal(db, userId, goalId);
  const endDate = goal && carryOverDate(goal, today);
  if (!endDate || endDate <= goal.endDate) return;
  await db.update(goals).set({ endDate, closedOn: null }).where(owned(userId, goalId));
}

/** Which day a log belongs to, or null when that day cannot be logged. */
function loggableDay(goal: Goal, date: string, today: string): string | null {
  if (isRepeating(goal)) return date <= today && isOnDay(goal, date) ? date : null;
  return minDate(date, today);
}

/** Sets what was logged for a day. Zero removes the log. */
export async function setLog(
  db: Db,
  userId: string,
  goalId: string,
  date: string,
  amount: number,
  today: string,
): Promise<void> {
  const goal = await findGoal(db, userId, goalId);
  const day = goal && loggableDay(goal, date, today);
  if (!day || goal.metric === "children") return;

  const isTick = goal.metric === "check";
  // A one-time tick has a single log, whichever day it was made on.
  const where =
    isTick && !isRepeating(goal)
      ? eq(checkins.goalId, goalId)
      : and(eq(checkins.goalId, goalId), eq(checkins.date, day));

  await db.transaction(async (tx) => {
    if (amount <= 0 || isTick) await tx.delete(checkins).where(where);
    if (amount <= 0) return;
    const value = isTick ? 1 : amount;
    await tx
      .insert(checkins)
      .values({ goalId, userId, date: day, amount: value })
      .onConflictDoUpdate({ target: [checkins.goalId, checkins.date], set: { amount: value } });
  });
}

/** Adds to what was logged for a day, for goals filled up bit by bit. */
export async function addLog(
  db: Db,
  userId: string,
  goalId: string,
  date: string,
  amount: number,
  today: string,
): Promise<void> {
  const goal = await findGoal(db, userId, goalId);
  const day = goal && loggableDay(goal, date, today);
  if (!day || goal.metric !== "count" || amount <= 0) return;
  await db
    .insert(checkins)
    .values({ goalId, userId, date: day, amount })
    .onConflictDoUpdate({
      target: [checkins.goalId, checkins.date],
      set: { amount: sql`${checkins.amount} + excluded.amount` },
    });
}
