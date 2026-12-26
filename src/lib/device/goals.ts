/**
 * The goals kept on this device and what can be done to them. Pure functions:
 * each takes the goals and gives back the changed ones, leaving the originals
 * alone. `at` is the moment of the change; when two devices changed the same
 * thing, the later one counts.
 */
import { minDate } from "../dates";
import type { GoalInput } from "../goal-input";
import { buildPlan, canContain, carryOverDate, type Goal, isOnDay, isRepeating, type Plan } from "../plan";

/** An amount of zero is a log that was taken back. It stays, so the other devices hear about it. */
export type Log = { amount: number; at: number };

export type StoredGoal = Goal & {
  createdAt: number;
  /** When anything except the logs last changed. */
  changedAt: number;
  /** date → what was logged that day */
  logs: Record<string, Log>;
  /** False keeps the goal on this device. Null while there is no account to share it with. */
  isShared: boolean | null;
};

export type Goals = ReadonlyMap<string, StoredGoal>;

const round2 = (n: number) => Math.round(n * 100) / 100;

const put = (goals: Goals, goal: StoredGoal): Goals => new Map(goals).set(goal.id, goal);

const edit = (goals: Goals, id: string, at: number, fields: Partial<Goal>): Goals => {
  const goal = goals.get(id);
  return goal ? put(goals, { ...goal, ...fields, changedAt: at }) : goals;
};

const hasLogs = (goal: StoredGoal) => Object.values(goal.logs).some((log) => log.amount > 0);

/* ---- Reading ---- */

const plans = new WeakMap<Goals, Plan>();

/** The goals as the follow-up engine takes them, soonest to end first. */
export function planOf(goals: Goals): Plan {
  let plan = plans.get(goals);
  if (!plan) {
    const sorted = [...goals.values()].sort((a, b) =>
      a.endDate === b.endDate ? a.createdAt - b.createdAt : a.endDate < b.endDate ? -1 : 1,
    );
    const checkins = sorted.flatMap(({ id, logs }) =>
      Object.entries(logs)
        .filter(([, log]) => log.amount > 0)
        .map(([date, log]) => ({ goalId: id, date, amount: log.amount })),
    );
    plan = buildPlan(sorted, checkins);
    plans.set(goals, plan);
  }
  return plan;
}

/** Every goal under this one, however deep. */
export function stepsUnder(goals: Goals, id: string): StoredGoal[] {
  const steps = [...goals.values()].filter((goal) => goal.parentId === id);
  return steps.flatMap((step) => [step, ...stepsUnder(goals, step.id)]);
}

/* ---- Making and editing goals ---- */

export type Saved = { ok: true; goals: Goals } | { ok: false; reason: "parent" | "notFound" | "locked" };

/** A parent has to be on this device and rank above the goal, which also makes a cycle impossible. */
function isValidParent(goals: Goals, input: GoalInput) {
  if (!input.parentId) return true;
  const parent = goals.get(input.parentId);
  return parent !== undefined && canContain(parent.kind, input.kind);
}

export function createGoal(
  goals: Goals,
  input: GoalInput,
  { id, isShared }: Pick<StoredGoal, "id" | "isShared">,
  at: number,
): Saved {
  if (!isValidParent(goals, input)) return { ok: false, reason: "parent" };
  const goal: StoredGoal = { ...input, id, closedOn: null, createdAt: at, changedAt: at, logs: {}, isShared };
  return { ok: true, goals: put(goals, goal) };
}

export function updateGoal(goals: Goals, id: string, input: GoalInput, at: number): Saved {
  const current = goals.get(id);
  if (!current || current.kind !== input.kind) return { ok: false, reason: "notFound" };
  // The parent it already has may be kept on another device only, so it is not looked up again.
  if (input.parentId !== current.parentId && !isValidParent(goals, input)) return { ok: false, reason: "parent" };

  // What a log means depends on these two, so they are fixed once there is one.
  const changesMeaning = current.metric !== input.metric || isRepeating(current) !== input.repeatDays > 0;
  if (changesMeaning && hasLogs(current)) return { ok: false, reason: "locked" };

  return { ok: true, goals: edit(goals, id, at, input) };
}

/** The goals under it stay and stand on their own. */
export function deleteGoal(goals: Goals, id: string, at: number): Goals {
  const next = new Map(goals);
  next.delete(id);
  for (const goal of goals.values()) {
    if (goal.parentId === id) next.set(goal.id, { ...goal, parentId: null, changedAt: at });
  }
  return next;
}

export const setClosed = (goals: Goals, id: string, closedOn: string | null, at: number): Goals =>
  edit(goals, id, at, { closedOn });

/** Moves an unfinished goal's last day into the current day, month or year. */
export function carryOver(goals: Goals, id: string, today: string, at: number): Goals {
  const goal = goals.get(id);
  const endDate = goal && carryOverDate(goal, today);
  if (!endDate || endDate <= goal.endDate) return goals;
  return edit(goals, id, at, { endDate, closedOn: null });
}

/**
 * Keeping a goal on this device takes the goals under it along, because they
 * would tell what it is about. Sharing it again leaves them where they are.
 */
export function setShared(goals: Goals, id: string, isShared: boolean): Goals {
  const goal = goals.get(id);
  if (!goal) return goals;
  const next = new Map(goals);
  for (const each of isShared ? [goal] : [goal, ...stepsUnder(goals, id)]) next.set(each.id, { ...each, isShared });
  return next;
}

/** The same answer for many goals at once. */
export function shareEach(goals: Goals, choose: (goal: StoredGoal) => boolean | null): Goals {
  const next = new Map(goals);
  for (const goal of goals.values()) {
    const isShared = choose(goal);
    if (isShared !== goal.isShared) next.set(goal.id, { ...goal, isShared });
  }
  return next;
}

/* ---- Logging ---- */

/** Which day a log belongs to, or null when that day cannot be logged. */
function loggableDay(goal: Goal, date: string, today: string): string | null {
  if (isRepeating(goal)) return date <= today && isOnDay(goal, date) ? date : null;
  return minDate(date, today);
}

/** Sets what was logged for a day. Zero takes the log back. */
export function setLog(goals: Goals, id: string, date: string, amount: number, today: string, at: number): Goals {
  const goal = goals.get(id);
  const day = goal && loggableDay(goal, date, today);
  if (!day || goal.metric === "children") return goals;

  const isTick = goal.metric === "check";
  const logs = { ...goal.logs };
  // A one-time tick has a single log, whichever day it was made on.
  for (const other of isTick && !isRepeating(goal) ? Object.keys(logs) : [day]) {
    if (logs[other]?.amount > 0) logs[other] = { amount: 0, at };
  }
  if (amount > 0) logs[day] = { amount: isTick ? 1 : round2(amount), at };
  return put(goals, { ...goal, logs });
}

/** Adds to what was logged for a day, for goals filled up bit by bit. */
export function addLog(goals: Goals, id: string, date: string, amount: number, today: string, at: number): Goals {
  const goal = goals.get(id);
  const day = goal && loggableDay(goal, date, today);
  if (!day || goal.metric !== "count" || amount <= 0) return goals;
  const total = round2((goal.logs[day]?.amount ?? 0) + amount);
  return put(goals, { ...goal, logs: { ...goal.logs, [day]: { amount: total, at } } });
}
