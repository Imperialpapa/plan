import { describe, expect, it } from "vitest";
import { type GoalInput, parseGoalInput } from "../goal-input";
import { getProgress } from "../plan";
import * as change from "./goals";
import type { Goals } from "./goals";

const TODAY = "2026-06-30";

const input = (over: Partial<GoalInput> = {}): GoalInput => ({
  kind: "month",
  title: "Goal",
  note: "",
  parentId: null,
  startDate: "2026-06-01",
  endDate: "2026-06-30",
  repeatDays: 0,
  metric: "check",
  target: null,
  unit: "",
  ...over,
});
const year = (over: Partial<GoalInput> = {}) =>
  input({ kind: "year", startDate: "2026-01-01", endDate: "2026-12-31", ...over });

/** Makes goals one after another, each a second later than the last. */
function make(all: Record<string, GoalInput>, isShared: boolean | null = null): Goals {
  return Object.entries(all).reduce<Goals>((goals, [id, value], i) => {
    const saved = change.createGoal(goals, value, { id, isShared }, 1000 * (i + 1));
    if (!saved.ok) throw new Error(saved.reason);
    return saved.goals;
  }, new Map());
}
const entry = (goals: Goals, id: string) => change.planOf(goals).byId.get(id)!;
const logsOf = (goals: Goals, id: string) => [...entry(goals, id).logs];

describe("reading", () => {
  it("lists goals by their last day, then in the order they were made", () => {
    const goals = make({ later: input({ endDate: "2026-07-31" }), first: input(), second: input() });
    expect(change.planOf(goals).entries.map((e) => e.goal.id)).toEqual(["first", "second", "later"]);
    expect(change.planOf(goals)).toBe(change.planOf(goals));
  });

  it("shows a goal on its own when its parent is not on this device", () => {
    const [goal] = make({ a: input() }).values();
    const goals: Goals = new Map([["a", { ...goal, parentId: "elsewhere" }]]);
    expect(entry(goals, "a").parent).toBeNull();
  });
});

describe("logging", () => {
  it("adds up amounts on the same day and replaces them when set", () => {
    let goals = make({ a: input({ metric: "count", target: 10 }) });
    goals = change.addLog(goals, "a", TODAY, 1.5, TODAY, 1);
    goals = change.addLog(goals, "a", TODAY, 2.25, TODAY, 2);
    expect(logsOf(goals, "a")).toEqual([[TODAY, 3.75]]);
    goals = change.setLog(goals, "a", TODAY, 2, TODAY, 3);
    expect(logsOf(goals, "a")).toEqual([[TODAY, 2]]);
    goals = change.setLog(goals, "a", TODAY, 0, TODAY, 4);
    expect(logsOf(goals, "a")).toEqual([]);
    // The other devices have to learn that it is gone.
    expect(goals.get("a")?.logs).toEqual({ [TODAY]: { amount: 0, at: 4 } });
  });

  it("unticks a one-time goal from any day", () => {
    let goals = make({ a: input() });
    goals = change.setLog(goals, "a", "2026-06-10", 1, TODAY, 1);
    goals = change.setLog(goals, "a", "2026-06-12", 1, TODAY, 2);
    expect(logsOf(goals, "a")).toEqual([["2026-06-12", 1]]);
    goals = change.setLog(goals, "a", TODAY, 0, TODAY, 3);
    expect(logsOf(goals, "a")).toEqual([]);
  });

  it("never logs the future, or a day a habit is not planned for", () => {
    // Weekdays only; June 27 2026 is a Saturday.
    let goals = make({
      task: input({ kind: "day", startDate: "2026-07-03", endDate: "2026-07-03" }),
      habit: input({ kind: "day", repeatDays: 0b0111110, endDate: "2026-12-31" }),
    });
    goals = change.setLog(goals, "task", "2026-07-03", 1, TODAY, 1);
    expect(logsOf(goals, "task")).toEqual([[TODAY, 1]]);

    goals = change.setLog(goals, "habit", "2026-06-27", 1, TODAY, 2);
    goals = change.setLog(goals, "habit", "2026-07-01", 1, TODAY, 3);
    expect(logsOf(goals, "habit")).toEqual([]);
    goals = change.setLog(goals, "habit", "2026-06-29", 1, TODAY, 4);
    expect(logsOf(goals, "habit")).toEqual([["2026-06-29", 1]]);
  });

  it("ignores goals that are measured by the goals under them, and ones that are gone", () => {
    const goals = make({ a: input({ metric: "children" }) });
    expect(change.setLog(goals, "a", TODAY, 1, TODAY, 1)).toBe(goals);
    expect(change.addLog(goals, "a", TODAY, 1, TODAY, 1)).toBe(goals);
    expect(change.setLog(goals, "gone", TODAY, 1, TODAY, 1)).toBe(goals);
  });
});

describe("editing", () => {
  it("fixes how a goal is measured once something is logged", () => {
    let goals = make({ a: input({ metric: "count", target: 10 }) });
    const loose = change.updateGoal(goals, "a", input({ metric: "check" }), 2);
    expect(loose.ok).toBe(true);
    if (loose.ok) goals = change.setLog(loose.goals, "a", TODAY, 1, TODAY, 3);
    const counted = input({ metric: "count", target: 5 });
    expect(change.updateGoal(goals, "a", counted, 4)).toEqual({ ok: false, reason: "locked" });
    expect(change.updateGoal(goals, "a", input({ title: "Renamed" }), 4).ok).toBe(true);
    // Taking the log back frees it again.
    expect(change.updateGoal(change.setLog(goals, "a", TODAY, 0, TODAY, 5), "a", counted, 6).ok).toBe(true);
  });

  it("only accepts a parent that is here and ranks higher", () => {
    const goals = make({ month: input(), year: year() });
    const under = (parentId: string) =>
      change.createGoal(goals, input({ parentId }), { id: "new", isShared: null }, 9).ok;
    expect(under("year")).toBe(true);
    expect(under("month")).toBe(false);
    expect(under("gone")).toBe(false);
    expect(change.updateGoal(goals, "month", input({ parentId: "month" }), 9).ok).toBe(false);
    expect(change.updateGoal(goals, "month", input({ kind: "event" }), 9)).toEqual({ ok: false, reason: "notFound" });
  });

  it("leaves a parent alone that is kept on another device", () => {
    const [goal] = make({ a: input() }).values();
    const goals: Goals = new Map([["a", { ...goal, parentId: "elsewhere" }]]);
    const saved = change.updateGoal(goals, "a", input({ title: "Renamed", parentId: "elsewhere" }), 9);
    expect(saved.ok && saved.goals.get("a")).toMatchObject({ title: "Renamed", parentId: "elsewhere" });
  });

  it("keeps smaller goals when their parent is deleted", () => {
    const goals = change.deleteGoal(make({ year: year(), month: input({ parentId: "year" }) }), "year", 9);
    expect(goals.has("year")).toBe(false);
    expect(goals.get("month")).toMatchObject({ parentId: null, changedAt: 9 });
  });

  it("carries an unfinished goal over without losing what was logged", () => {
    let goals = make({ a: input({ metric: "count", target: 10 }) });
    goals = change.setLog(goals, "a", "2026-06-20", 7, TODAY, 2);
    goals = change.carryOver(goals, "a", "2026-07-02", 3);
    expect(entry(goals, "a").goal).toMatchObject({ startDate: "2026-06-01", endDate: "2026-07-31" });
    expect(getProgress(entry(goals, "a"), "2026-07-02").actual).toBe(7);
    // There is nowhere to carry a goal to that already runs until then.
    expect(change.carryOver(goals, "a", "2026-07-02", 4)).toBe(goals);
  });
});

describe("choosing what is shared", () => {
  const family = () =>
    make({ year: year(), month: input({ parentId: "year" }), day: input({ kind: "day", parentId: "month" }) }, true);
  const shared = (goals: Goals) => [...goals.values()].filter((g) => g.isShared).map((g) => g.id);

  it("takes the goals under a private one along", () => {
    expect(shared(change.setShared(family(), "month", false))).toEqual(["year"]);
    expect(shared(change.setShared(family(), "day", false))).toEqual(["year", "month"]);
  });

  it("shares again only the goal that was picked", () => {
    const hidden = change.setShared(family(), "year", false);
    expect(shared(change.setShared(hidden, "year", true))).toEqual(["year"]);
  });
});

describe("parseGoalInput", () => {
  const errorsOf = (over: Record<string, unknown>) => {
    const result = parseGoalInput({ ...input(), ...over });
    return result.ok ? {} : result.errors;
  };

  it("reports the field that needs fixing", () => {
    expect(errorsOf({})).toEqual({});
    expect(errorsOf({ title: "   " })).toEqual({ title: "invalid" });
    expect(errorsOf({ title: "a".repeat(101) })).toEqual({ title: "tooLong" });
    expect(errorsOf({ metric: "count", target: null })).toEqual({ target: "invalid" });
    expect(errorsOf({ metric: "count", target: 0.001 })).toEqual({ target: "invalid" });
    expect(errorsOf({ endDate: "2026-06-29" })).toEqual({ period: "invalid" });
    expect(errorsOf({ kind: "event", endDate: "2026-05-01" })).toEqual({ period: "invalid" });
    expect(errorsOf({ kind: "day", metric: "children" })).toEqual({ metric: "invalid" });
    // One Tuesday, repeated on Mondays only.
    expect(errorsOf({ kind: "day", startDate: TODAY, endDate: TODAY, repeatDays: 0b0000010 })).toEqual({ repeat: "invalid" });
  });

  it("survives input that is not a goal at all", () => {
    for (const value of [null, "x", 3, {}, []]) expect(parseGoalInput(value).ok).toBe(false);
  });

  it("drops the target when the goal is not counted", () => {
    expect(parseGoalInput({ ...input(), target: 5, unit: "km" })).toMatchObject({ ok: true, input: { target: null, unit: "" } });
  });
});
