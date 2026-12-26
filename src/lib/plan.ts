/**
 * The follow-up engine: given goals and what has been logged, works out where
 * each goal stands today and which ones need attention. Pure functions only,
 * so every rule here can be tested without a database or a clock.
 */
import {
  addDays,
  countWeekdays,
  diffDays,
  eachDay,
  hasWeekday,
  maxDate,
  minDate,
  monthEnd,
  monthOf,
  weekdayOf,
  yearEnd,
  yearOf,
} from "./dates";

export const KINDS = ["year", "month", "day", "event"] as const;
export type Kind = (typeof KINDS)[number];

/** check: done or not · count: add up to a number · children: average of the goals under it */
export const METRICS = ["check", "count", "children"] as const;
export type Metric = (typeof METRICS)[number];

export type Goal = {
  id: string;
  kind: Kind;
  title: string;
  note: string;
  parentId: string | null;
  startDate: string;
  endDate: string;
  /** Weekday bitmask. Non-zero only for daily goals that repeat. */
  repeatDays: number;
  metric: Metric;
  /** Amount to reach. For a repeating daily goal, the amount per day. */
  target: number | null;
  unit: string;
  /** Set when the person decided to stop or wrap up without finishing. */
  closedOn: string | null;
};

export type Checkin = { goalId: string; date: string; amount: number };

export type Entry = {
  goal: Goal;
  /** date → amount logged that day */
  logs: Map<string, number>;
  parent: Entry | null;
  children: Entry[];
};

export type Plan = { entries: Entry[]; byId: Map<string, Entry> };

export type Pace =
  | "upcoming"
  | "onTrack"
  | "ahead"
  | "behind"
  | "done"
  | "overdue"
  | "ended" // a repeating goal whose period is over
  | "closed";

export type Progress = {
  pace: Pace;
  done: boolean;
  doneOn: string | null;
  /** Amount so far, in the goal's own unit (days for repeating goals). */
  actual: number;
  total: number;
  /** 0–1 */
  ratio: number;
  /** 0–1: where the goal should be by today if it moved evenly. */
  expected: number;
  /** 0–1: how much of the period has passed. */
  elapsed: number;
  /** Whole days until the last day; 0 on the last day, negative afterwards. */
  daysLeft: number;
};

/** Which goals can sit under which: a parent must always rank higher. */
const RANK: Record<Kind, number> = { year: 4, month: 3, event: 2, day: 1 };
export const canContain = (parent: Kind, child: Kind) => RANK[parent] > RANK[child];

export const isRepeating = (goal: Goal) => goal.kind === "day" && goal.repeatDays > 0;
const dayTarget = (goal: Goal) => (goal.metric === "count" ? (goal.target ?? 1) : 1);

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function buildPlan(goals: Goal[], checkins: Checkin[]): Plan {
  const byId = new Map<string, Entry>();
  for (const goal of goals) {
    byId.set(goal.id, { goal, logs: new Map(), parent: null, children: [] });
  }
  for (const { goalId, date, amount } of checkins) byId.get(goalId)?.logs.set(date, amount);
  for (const entry of byId.values()) {
    const parent = entry.goal.parentId ? byId.get(entry.goal.parentId) : undefined;
    // The rank check also makes a cycle impossible, whatever is in the database.
    if (parent && canContain(parent.goal.kind, entry.goal.kind)) {
      entry.parent = parent;
      parent.children.push(entry);
    }
  }
  return { entries: [...byId.values()], byId };
}

/** The last day a repeating goal counts: it stops the day it is closed. */
function lastActiveDay(goal: Goal): string {
  return goal.closedOn ? minDate(goal.endDate, addDays(goal.closedOn, -1)) : goal.endDate;
}

/** Is this daily goal on the list for `date`? */
export function isOnDay(goal: Goal, date: string): boolean {
  if (goal.kind !== "day") return false;
  if (!isRepeating(goal)) return !goal.closedOn && goal.endDate === date;
  return (
    date >= goal.startDate && date <= lastActiveDay(goal) && hasWeekday(goal.repeatDays, weekdayOf(date))
  );
}

export function isDoneOnDay(entry: Entry, date: string): boolean {
  const target = dayTarget(entry.goal);
  if (isRepeating(entry.goal)) return (entry.logs.get(date) ?? 0) >= target;
  return sumLogs(entry) >= target;
}

export function sumLogs(entry: Entry): number {
  let sum = 0;
  for (const amount of entry.logs.values()) sum += amount;
  return round2(sum);
}

/** The day the running total first reached the target. */
function reachedOn(entry: Entry, target: number): string | null {
  let sum = 0;
  for (const [date, amount] of [...entry.logs].sort(([a], [b]) => (a < b ? -1 : 1))) {
    sum = round2(sum + amount);
    if (sum >= target) return date;
  }
  return null;
}

export type Tally = { done: number; scheduled: number };

/**
 * How often a repeating goal was kept since `from`. There is still time to do
 * today's, so today only counts once it is done.
 */
function countKept(entry: Entry, from: string, today: string): Tally {
  const { goal } = entry;
  const tally = { done: 0, scheduled: 0 };
  for (const date of eachDay(maxDate(goal.startDate, from), minDate(lastActiveDay(goal), today))) {
    if (!isOnDay(goal, date)) continue;
    const isDone = isDoneOnDay(entry, date);
    if (isDone) tally.done++;
    if (isDone || date !== today) tally.scheduled++;
  }
  return tally;
}

const RECENT_DAYS = 14;

/** Over the last two weeks. */
export const recentRate = (entry: Entry, today: string) =>
  countKept(entry, addDays(today, 1 - RECENT_DAYS), today);

export type HabitDay = { date: string; isPlanned: boolean; isDone: boolean };

/** The same two weeks, day by day. */
export const recentDays = (entry: Entry, today: string): HabitDay[] =>
  eachDay(addDays(today, 1 - RECENT_DAYS), today).map((date) => {
    const isPlanned = isOnDay(entry.goal, date);
    return { date, isPlanned, isDone: isPlanned && isDoneOnDay(entry, date) };
  });

/** Since the goal began. */
export const overallRate = (entry: Entry, today: string) => countKept(entry, entry.goal.startDate, today);

const isSlipping = ({ done, scheduled }: Tally) =>
  scheduled >= 3 && done / scheduled < 0.5;

export function getProgress(entry: Entry, today: string): Progress {
  const { goal } = entry;
  const days = diffDays(goal.startDate, goal.endDate) + 1;
  // Today is still in play, so only the days before it count as passed.
  const daysPassed = Math.min(days, Math.max(0, diffDays(goal.startDate, today)));
  const elapsed = daysPassed / days;
  const daysLeft = diffDays(today, goal.endDate);
  const isOver = daysLeft < 0;
  const base = { elapsed, daysLeft };

  const settle = (pace: Pace, done: boolean, notStarted: boolean): Pace => {
    if (done) return "done";
    if (goal.closedOn) return "closed";
    if (isOver) return isRepeating(goal) ? "ended" : "overdue";
    if (today < goal.startDate && notStarted) return "upcoming";
    return pace;
  };

  if (isRepeating(goal)) {
    const last = lastActiveDay(goal);
    const total = countWeekdays(goal.startDate, last, goal.repeatDays);
    let actual = 0;
    for (const [date, amount] of entry.logs) {
      if (amount >= dayTarget(goal) && isOnDay(goal, date)) actual++;
    }
    const due = countWeekdays(goal.startDate, minDate(last, addDays(today, -1)), goal.repeatDays);
    const pace = isSlipping(recentRate(entry, today)) ? "behind" : "onTrack";
    const done = isOver && total > 0 && actual >= total;
    return {
      ...base,
      pace: settle(pace, done, actual === 0),
      done,
      doneOn: done ? goal.endDate : null,
      actual,
      total,
      ratio: total ? clamp01(actual / total) : 0,
      expected: total ? due / total : 0,
    };
  }

  if (goal.metric === "children") {
    // Goals the person wrapped up early no longer pull the average down.
    const parts = entry.children
      .map((child) => getProgress(child, today))
      .filter((p) => p.pace !== "closed");
    const settled = parts.filter((p) => p.done || p.pace === "ended");
    const average = (pick: (p: Progress) => number) =>
      parts.length ? parts.reduce((sum, p) => sum + pick(p), 0) / parts.length : 0;
    const ratio = average((p) => p.ratio);
    const expected = average((p) => p.expected);
    const done = parts.length > 0 && settled.length === parts.length;
    const pace = expected - ratio > 0.1 ? "behind" : ratio - expected > 0.1 ? "ahead" : "onTrack";
    return {
      ...base,
      pace: settle(pace, done, ratio === 0),
      done,
      doneOn: done
        ? parts.map((p) => p.doneOn ?? "").reduce(maxDate, "") || goal.endDate
        : null,
      actual: settled.length,
      total: parts.length,
      ratio,
      expected,
    };
  }

  const total = goal.metric === "count" ? (goal.target ?? 1) : 1;
  const actual = sumLogs(entry);
  const done = actual >= total;
  // A one-day task and a done-or-not goal have no halfway point to be late for.
  const isEven = goal.metric === "count" && goal.kind !== "day";
  const expected = isEven ? elapsed : isOver ? 1 : 0;
  let pace: Pace = "onTrack";
  if (isEven) {
    const gap = actual - expected * total;
    const slack = Math.max(Math.min(1, total * 0.5), expected * total * 0.15);
    // Give every goal a short run-up before calling it late.
    const isWarmedUp = daysPassed >= Math.max(2, days * 0.1);
    if (gap < -slack && isWarmedUp) pace = "behind";
    else if (gap > slack) pace = "ahead";
  }
  return {
    ...base,
    pace: settle(pace, done, actual === 0),
    done,
    doneOn: done ? reachedOn(entry, total) : null,
    actual,
    total,
    ratio: clamp01(actual / total),
    expected,
  };
}

/** Books come in whole numbers, kilometres may not: follow what the person uses. */
const isWhole = ({ total, actual }: Progress) => Number.isInteger(total) && Number.isInteger(actual);

/** How far ahead (+) or behind (−) a counted goal is, in its own unit. */
export function paceGap(progress: Progress): number {
  const gap = progress.actual - progress.expected * progress.total;
  return isWhole(progress) ? Math.round(gap) || Math.sign(gap) : Math.round(gap * 10) / 10;
}

export type CatchUp = { amount: number; per: "day" | "week" | "month" | "rest" };

/** The steady rate that still reaches the target by the last day. */
export function catchUp(progress: Progress): CatchUp {
  const remaining = Math.max(0, progress.total - progress.actual);
  const days = Math.max(1, progress.daysLeft + 1);
  const step = isWhole(progress) ? 1 : 10;
  const up = (n: number) => Math.ceil(n * step - 1e-9) / step;
  const perDay = remaining / days;
  if (perDay >= 1) return { amount: up(perDay), per: "day" };
  if (perDay * 7 >= 1 && days > 7) return { amount: up(perDay * 7), per: "week" };
  if (perDay * 30 >= 1 && days > 31) return { amount: up(perDay * 30), per: "month" };
  return { amount: round2(remaining), per: "rest" };
}

export type Attention =
  | { type: "overdue"; entry: Entry; progress: Progress }
  | { type: "behind"; entry: Entry; progress: Progress }
  | ({ type: "slipping"; entry: Entry; progress: Progress } & Tally)
  | { type: "dueSoon"; entry: Entry; progress: Progress }
  | { type: "noSteps"; entry: Entry; progress: Progress };

const DUE_SOON_DAYS: Partial<Record<Kind, number>> = { year: 30, month: 7 };

/** What the person should look at today, most pressing first. */
export function getAttention(plan: Plan, today: string): Attention[] {
  const found: Attention[] = [];
  for (const entry of plan.entries) {
    const { goal } = entry;
    const progress = getProgress(entry, today);
    if (progress.pace === "overdue") {
      found.push({ type: "overdue", entry, progress });
    } else if (progress.done || goal.closedOn || progress.pace === "ended" || today < goal.startDate) {
      continue;
    } else if (goal.metric === "children") {
      // A late step raises its own item, so the parent stays quiet.
      if (progress.total === 0) found.push({ type: "noSteps", entry, progress });
    } else if (isRepeating(goal)) {
      const recent = recentRate(entry, today);
      if (isSlipping(recent)) found.push({ type: "slipping", entry, progress, ...recent });
    } else if (progress.pace === "behind") {
      found.push({ type: "behind", entry, progress });
    } else if (goal.metric === "check" && progress.daysLeft <= (DUE_SOON_DAYS[goal.kind] ?? -1)) {
      found.push({ type: "dueSoon", entry, progress });
    }
  }
  const order: Attention["type"][] = ["overdue", "behind", "slipping", "dueSoon", "noSteps"];
  return found.sort(
    (a, b) =>
      order.indexOf(a.type) - order.indexOf(b.type) ||
      a.progress.daysLeft - b.progress.daysLeft ||
      b.progress.expected - b.progress.ratio - (a.progress.expected - a.progress.ratio),
  );
}

/** Where "carry on" moves the last day of an unfinished goal. Events keep their date. */
export function carryOverDate(goal: Goal, today: string): string | null {
  switch (goal.kind) {
    case "day":
      return isRepeating(goal) ? null : today;
    case "month":
      return monthEnd(yearOf(today), monthOf(today));
    case "year":
      return yearEnd(yearOf(today));
    case "event":
      return null;
  }
}

export type DayStat = { date: string; planned: number; done: number };

/** Planned and finished daily goals for every day in the range. */
export function dayStats(plan: Plan, from: string, to: string): DayStat[] {
  const stats = new Map(eachDay(from, to).map((date) => [date, { date, planned: 0, done: 0 }]));
  for (const entry of plan.entries) {
    const { goal } = entry;
    if (goal.kind !== "day") continue;
    const dates = isRepeating(goal)
      ? eachDay(maxDate(goal.startDate, from), minDate(lastActiveDay(goal), to))
      : [goal.endDate];
    for (const date of dates) {
      const stat = stats.get(date);
      if (!stat || !isOnDay(goal, date)) continue;
      stat.planned++;
      if (isDoneOnDay(entry, date)) stat.done++;
    }
  }
  return [...stats.values()];
}

/**
 * The share of daily goals that got done, or null when none were due yet.
 * As with single goals, what is left to do today does not count against it.
 */
export function getRate(stats: DayStat[], today: string): number | null {
  let planned = 0;
  let done = 0;
  for (const stat of stats) {
    if (stat.date > today) continue;
    planned += stat.date === today ? stat.done : stat.planned;
    done += stat.done;
  }
  return planned ? done / planned : null;
}

/**
 * Consecutive days with at least one daily goal done. Days with nothing
 * planned are skipped, and today only counts once something is done.
 */
export function getStreaks(plan: Plan, today: string): { current: number; best: number } {
  const starts = plan.entries.filter((e) => e.goal.kind === "day").map((e) => e.goal.startDate);
  const first = starts.reduce(minDate, today);
  let run = 0;
  let best = 0;
  for (const { date, planned, done } of dayStats(plan, first, today)) {
    if (done > 0) best = Math.max(best, ++run);
    else if (planned > 0 && date !== today) run = 0;
  }
  return { current: run, best };
}
