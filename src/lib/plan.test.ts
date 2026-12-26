import { describe, expect, it } from "vitest";
import { EVERY_DAY } from "./dates";
import {
  buildPlan,
  carryOverDate,
  catchUp,
  type Checkin,
  dayStats,
  getAttention,
  getProgress,
  getRate,
  getStreaks,
  type Goal,
  isOnDay,
  overallRate,
  paceGap,
  recentDays,
  recentRate,
} from "./plan";

const TODAY = "2026-06-30";
const WEEKDAYS = 0b0111110;

function goal(id: string, over: Partial<Goal> = {}): Goal {
  return {
    id,
    kind: "month",
    title: id,
    note: "",
    parentId: null,
    startDate: "2026-06-01",
    endDate: "2026-06-30",
    repeatDays: 0,
    metric: "check",
    target: null,
    unit: "",
    closedOn: null,
    ...over,
  };
}
const yearGoal = (id: string, over: Partial<Goal> = {}) =>
  goal(id, { kind: "year", startDate: "2026-01-01", endDate: "2026-12-31", ...over });
const habit = (id: string, over: Partial<Goal> = {}) =>
  goal(id, { kind: "day", repeatDays: EVERY_DAY, ...over });
const task = (id: string, date: string, over: Partial<Goal> = {}) =>
  goal(id, { kind: "day", startDate: date, endDate: date, ...over });

const log = (goalId: string, date: string, amount = 1): Checkin => ({ goalId, date, amount });
const progressOf = (goals: Goal[], logs: Checkin[] = [], today = TODAY, id = goals[0].id) =>
  getProgress(buildPlan(goals, logs).byId.get(id)!, today);

describe("counted goals", () => {
  const books = yearGoal("books", { metric: "count", target: 24, unit: "권" });

  it("compares what is logged with an even pace", () => {
    // 180 of 365 days have passed: 24 × 180/365 ≈ 11.8 books expected.
    const behind = progressOf([books], [log("books", "2026-02-01", 7)]);
    expect(behind.pace).toBe("behind");
    expect(paceGap(behind)).toBe(-5);

    expect(progressOf([books], [log("books", "2026-02-01", 11)]).pace).toBe("onTrack");
    expect(progressOf([books], [log("books", "2026-02-01", 16)]).pace).toBe("ahead");
  });

  it("is done as soon as the target is reached, on the day it was reached", () => {
    const p = progressOf([books], [log("books", "2026-05-02", 10), log("books", "2026-03-01", 14)]);
    expect(p).toMatchObject({ pace: "done", done: true, ratio: 1, doneOn: "2026-05-02" });
  });

  it("does not call a goal late in its first days", () => {
    const run = goal("run", { metric: "count", target: 100, unit: "km" });
    expect(progressOf([run], [], "2026-06-03").pace).toBe("onTrack");
    expect(progressOf([run], [], "2026-06-08").pace).toBe("behind");
  });

  it("does not nag about small counts until a whole step is missing", () => {
    const two = goal("two", { metric: "count", target: 2, unit: "권" });
    expect(progressOf([two], [], "2026-06-12").pace).toBe("onTrack");
    expect(progressOf([two], [], "2026-06-20").pace).toBe("behind");
  });

  it("speaks in whole steps when the person counts in whole numbers", () => {
    const two = goal("two", { metric: "count", target: 2, unit: "권" });
    expect(paceGap(progressOf([two], [], "2026-06-20"))).toBe(-1);
    const run = goal("run", { metric: "count", target: 40, unit: "km" });
    expect(paceGap(progressOf([run], [log("run", "2026-06-02", 5.5)], "2026-06-16"))).toBe(-14.5);
  });

  it("adds decimals without floating point noise", () => {
    const run = goal("run", { metric: "count", target: 0.3, unit: "km" });
    const p = progressOf([run], [log("run", "2026-06-01", 0.1), log("run", "2026-06-02", 0.2)]);
    expect(p.actual).toBe(0.3);
    expect(p.done).toBe(true);
  });
});

describe("catchUp", () => {
  const at = (total: number, actual: number, daysLeft: number) =>
    catchUp({ total, actual, daysLeft } as Parameters<typeof catchUp>[0]);

  it("picks the unit of time where the amount is at least one", () => {
    expect(at(100, 40, 9)).toEqual({ amount: 6, per: "day" });
    expect(at(24, 9, 40)).toEqual({ amount: 3, per: "week" });
    expect(at(24, 16, 184)).toEqual({ amount: 2, per: "month" });
    expect(at(24, 23, 183)).toEqual({ amount: 1, per: "rest" });
  });

  it("really reaches the target at the suggested rate", () => {
    for (const [total, actual, daysLeft] of [
      [100, 40, 9],
      [24, 9, 40],
      [1000, 1, 100],
    ]) {
      const { amount, per } = at(total, actual, daysLeft);
      const periods = (daysLeft + 1) / { day: 1, week: 7, month: 30, rest: 1 }[per];
      expect(amount * periods + actual).toBeGreaterThanOrEqual(total);
    }
  });
});

describe("done-or-not goals", () => {
  it("have no halfway point, so they are never behind, only overdue", () => {
    const g = goal("g");
    expect(progressOf([g], [], "2026-06-29").pace).toBe("onTrack");
    expect(progressOf([g], [], "2026-06-30").pace).toBe("onTrack");
    expect(progressOf([g], [], "2026-07-01").pace).toBe("overdue");
    expect(progressOf([g], [log("g", "2026-06-10")], "2026-07-01").pace).toBe("done");
    expect(progressOf([goal("g", { closedOn: "2026-06-20" })]).pace).toBe("closed");
    expect(progressOf([g], [], "2026-05-20").pace).toBe("upcoming");
  });
});

describe("repeating goals", () => {
  it("count scheduled days only", () => {
    const p = progressOf(
      [habit("h", { repeatDays: WEEKDAYS })],
      [log("h", "2026-06-01"), log("h", "2026-06-06"), log("h", "2026-06-29")],
    );
    // June 2026 has 22 weekdays; June 6 is a Saturday, so that log does not count.
    expect(p).toMatchObject({ total: 22, actual: 2 });
  });

  it("need the full daily amount", () => {
    const words = habit("w", { metric: "count", target: 30, unit: "개" });
    const p = progressOf([words], [log("w", "2026-06-01", 29), log("w", "2026-06-02", 30)]);
    expect(p.actual).toBe(1);
  });

  it("report slipping from the last two weeks, not from old history", () => {
    const h = habit("h", { startDate: "2026-01-01", endDate: "2026-12-31" });
    const early = Array.from({ length: 28 }, (_, i) => log("h", `2026-02-${String(i + 1).padStart(2, "0")}`));
    expect(progressOf([h], early).pace).toBe("behind");
    const recent = Array.from({ length: 14 }, (_, i) => log("h", `2026-06-${16 + i}`));
    expect(progressOf([h], recent).pace).toBe("onTrack");
  });

  it("count today only once it is done", () => {
    const h = habit("h", { startDate: TODAY, endDate: "2026-12-31" });
    const rate = (logs: Checkin[]) => overallRate(buildPlan([h], logs).byId.get("h")!, TODAY);
    expect(rate([])).toEqual({ done: 0, scheduled: 0 });
    expect(rate([log("h", TODAY)])).toEqual({ done: 1, scheduled: 1 });
  });

  it("look back exactly two weeks for the recent rate", () => {
    const everyDay = Array.from({ length: 30 }, (_, i) => log("h", `2026-06-${String(i + 1).padStart(2, "0")}`));
    const rate = (logs: Checkin[]) => recentRate(buildPlan([habit("h")], logs).byId.get("h")!, TODAY);
    expect(rate(everyDay)).toEqual({ done: 14, scheduled: 14 });
    expect(rate(everyDay.slice(0, 29))).toEqual({ done: 13, scheduled: 13 });
  });

  it("list the last two weeks day by day, ending today", () => {
    const entry = buildPlan([habit("h", { repeatDays: WEEKDAYS })], [log("h", "2026-06-29")]).byId.get("h")!;
    const days = recentDays(entry, TODAY);
    expect([days.length, days[0].date, days[13].date]).toEqual([14, "2026-06-17", TODAY]);
    expect(days.filter((d) => d.isPlanned).length).toBe(10);
    expect(days.filter((d) => d.isDone).map((d) => d.date)).toEqual(["2026-06-29"]);
  });

  it("stop on the day they are closed and end instead of going overdue", () => {
    const closed = habit("h", { closedOn: "2026-06-10" });
    expect(isOnDay(closed, "2026-06-09")).toBe(true);
    expect(isOnDay(closed, "2026-06-10")).toBe(false);
    expect(progressOf([habit("h")], [log("h", "2026-06-01")], "2026-07-05").pace).toBe("ended");
  });
});

describe("goals measured by smaller goals", () => {
  const parent = yearGoal("p", { metric: "children" });
  const child = (id: string, over: Partial<Goal> = {}) => goal(id, { parentId: "p", ...over });

  it("average the goals under them", () => {
    const half = child("half", { metric: "count", target: 10 });
    const p = progressOf([parent, child("a"), half], [log("a", "2026-06-02"), log("half", "2026-06-02", 5)]);
    expect(p.ratio).toBeCloseTo(0.75);
    expect(p).toMatchObject({ actual: 1, total: 2, done: false });
  });

  it("ignore goals that were wrapped up unfinished", () => {
    const p = progressOf([parent, child("a"), child("b", { closedOn: "2026-06-05" })], [log("a", "2026-06-02")]);
    expect(p).toMatchObject({ done: true, ratio: 1, doneOn: "2026-06-02" });
  });

  it("are not done while empty", () => {
    expect(progressOf([parent])).toMatchObject({ done: false, ratio: 0, total: 0 });
  });

  it("never loop, even if the stored parents point at each other", () => {
    const a = goal("a", { metric: "children", parentId: "b" });
    const b = goal("b", { metric: "children", parentId: "a" });
    expect(() => progressOf([a, b])).not.toThrow();
  });
});

describe("getAttention", () => {
  it("lists what needs a decision, most pressing first, and nothing else", () => {
    const goals = [
      yearGoal("behind", { metric: "count", target: 24 }),
      yearGoal("fine", { metric: "count", target: 24 }),
      task("missed", "2026-06-28"),
      task("today", TODAY),
      goal("lastDay"),
      yearGoal("empty", { metric: "children" }),
      habit("slipping"),
      goal("closed", { endDate: "2026-06-10", closedOn: "2026-06-12" }),
      yearGoal("halfYearAway"),
    ];
    const items = getAttention(buildPlan(goals, [log("fine", "2026-06-01", 12)]), TODAY);
    expect(items.map((i) => [i.type, i.entry.goal.id])).toEqual([
      ["overdue", "missed"],
      ["behind", "behind"],
      ["slipping", "slipping"],
      ["dueSoon", "lastDay"],
      ["noSteps", "empty"],
    ]);
  });
});

describe("carryOverDate", () => {
  it("moves unfinished goals into the current period", () => {
    expect(carryOverDate(task("t", "2026-06-01"), TODAY)).toBe(TODAY);
    expect(carryOverDate(goal("m", { endDate: "2026-04-30" }), TODAY)).toBe("2026-06-30");
    expect(carryOverDate(yearGoal("y"), "2027-01-03")).toBe("2027-12-31");
    expect(carryOverDate(goal("e", { kind: "event" }), TODAY)).toBeNull();
    expect(carryOverDate(habit("h"), TODAY)).toBeNull();
  });
});

describe("dayStats and streaks", () => {
  it("count tasks and habits per day", () => {
    const plan = buildPlan(
      [habit("h", { repeatDays: WEEKDAYS }), task("t", "2026-06-05"), task("dropped", "2026-06-05", { closedOn: "2026-06-05" })],
      [log("h", "2026-06-05")],
    );
    expect(dayStats(plan, "2026-06-05", "2026-06-06")).toEqual([
      { date: "2026-06-05", planned: 2, done: 1 },
      { date: "2026-06-06", planned: 0, done: 0 },
    ]);
  });

  it("give a rate that what is left for today, or planned for later, does not lower", () => {
    const stats = [
      { date: "2026-06-29", planned: 2, done: 1 },
      { date: TODAY, planned: 3, done: 1 },
      { date: "2026-07-01", planned: 3, done: 0 },
    ];
    expect(getRate(stats, TODAY)).toBeCloseTo(2 / 3);
    expect(getRate(stats.slice(2), TODAY)).toBeNull();
  });

  it("carry a streak over days with nothing planned and through an unfinished today", () => {
    const logs = ["2026-06-24", "2026-06-25", "2026-06-26", "2026-06-29"].map((d) => log("h", d));
    const plan = buildPlan([habit("h", { repeatDays: WEEKDAYS })], logs);
    expect(getStreaks(plan, TODAY)).toEqual({ current: 4, best: 4 });
  });

  it("break a streak on a planned day with nothing done", () => {
    const logs = ["2026-06-22", "2026-06-23", "2026-06-24", "2026-06-29"].map((d) => log("h", d));
    const plan = buildPlan([habit("h", { repeatDays: WEEKDAYS })], logs);
    expect(getStreaks(plan, TODAY)).toEqual({ current: 1, best: 3 });
  });
});
