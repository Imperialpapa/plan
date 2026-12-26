import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "./db/schema";
import type { Db } from "./db";
import { type GoalInput, parseGoalInput } from "./goal-input";
import { buildPlan, getProgress } from "./plan";
import { addLog, carryOver, createGoal, deleteGoal, loadGoals, setClosed, setLog, updateGoal } from "./store";

const TODAY = "2026-06-30";
let db: Db;

// Starting the embedded database can take a while on a busy machine.
beforeAll(async () => {
  const lite = drizzle({ client: new PGlite(), schema });
  await migrate(lite, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  db = lite;
  await db.insert(schema.user).values([
    { id: "ann", name: "Ann", email: "ann@example.com" },
    { id: "bob", name: "Bob", email: "bob@example.com" },
  ]);
}, 60_000);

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

async function add(userId: string, over: Partial<GoalInput> = {}): Promise<string> {
  const result = await createGoal(db, userId, input(over));
  if (!result.ok) throw new Error(result.reason);
  return result.id;
}
async function read(userId: string, id: string) {
  const { goals, checkins } = await loadGoals(db, userId);
  return buildPlan(goals, checkins).byId.get(id);
}

describe("ownership", () => {
  it("keeps one person's goals out of reach of another", async () => {
    const id = await add("ann", { metric: "count", target: 10 });

    expect(await read("bob", id)).toBeUndefined();
    await setLog(db, "bob", id, TODAY, 5, TODAY);
    await addLog(db, "bob", id, TODAY, 5, TODAY);
    await setClosed(db, "bob", id, TODAY);
    await carryOver(db, "bob", id, "2026-07-02");
    await deleteGoal(db, "bob", id);
    expect(await updateGoal(db, "bob", id, input({ title: "Mine now" }))).toEqual({ ok: false, reason: "notFound" });
    expect(await createGoal(db, "bob", input({ kind: "day", parentId: id }))).toEqual({ ok: false, reason: "parent" });

    const entry = await read("ann", id);
    expect(entry?.goal).toMatchObject({ title: "Goal", closedOn: null, endDate: "2026-06-30" });
    expect(entry?.logs.size).toBe(0);
  });
});

describe("logging", () => {
  it("adds up amounts on the same day and replaces them when set", async () => {
    const id = await add("ann", { metric: "count", target: 10 });
    await addLog(db, "ann", id, TODAY, 1.5, TODAY);
    await addLog(db, "ann", id, TODAY, 2.25, TODAY);
    expect((await read("ann", id))?.logs.get(TODAY)).toBe(3.75);
    await setLog(db, "ann", id, TODAY, 2, TODAY);
    expect((await read("ann", id))?.logs.get(TODAY)).toBe(2);
    await setLog(db, "ann", id, TODAY, 0, TODAY);
    expect((await read("ann", id))?.logs.size).toBe(0);
  });

  it("unticks a one-time goal from any day", async () => {
    const id = await add("ann");
    await setLog(db, "ann", id, "2026-06-10", 1, TODAY);
    await setLog(db, "ann", id, "2026-06-12", 1, TODAY);
    expect([...(await read("ann", id))!.logs]).toEqual([["2026-06-12", 1]]);
    await setLog(db, "ann", id, TODAY, 0, TODAY);
    expect((await read("ann", id))?.logs.size).toBe(0);
  });

  it("never logs the future, or a day a habit is not planned for", async () => {
    const task = await add("ann", { kind: "day", startDate: "2026-07-03", endDate: "2026-07-03" });
    await setLog(db, "ann", task, "2026-07-03", 1, TODAY);
    expect([...(await read("ann", task))!.logs.keys()]).toEqual([TODAY]);

    // Weekdays only; June 27 2026 is a Saturday.
    const habit = await add("ann", { kind: "day", repeatDays: 0b0111110, endDate: "2026-12-31" });
    await setLog(db, "ann", habit, "2026-06-27", 1, TODAY);
    await setLog(db, "ann", habit, "2026-07-01", 1, TODAY);
    expect((await read("ann", habit))?.logs.size).toBe(0);
    await setLog(db, "ann", habit, "2026-06-29", 1, TODAY);
    expect((await read("ann", habit))?.logs.size).toBe(1);
  });
});

describe("editing", () => {
  it("fixes how a goal is measured once something is logged", async () => {
    const id = await add("ann", { metric: "count", target: 10 });
    expect((await updateGoal(db, "ann", id, input({ metric: "check" }))).ok).toBe(true);
    await setLog(db, "ann", id, TODAY, 1, TODAY);
    expect(await updateGoal(db, "ann", id, input({ metric: "count", target: 5 }))).toEqual({ ok: false, reason: "locked" });
    expect((await updateGoal(db, "ann", id, input({ title: "Renamed" }))).ok).toBe(true);
  });

  it("only accepts a parent that ranks higher", async () => {
    const month = await add("ann");
    const year = await add("ann", { kind: "year", startDate: "2026-01-01", endDate: "2026-12-31" });
    expect((await createGoal(db, "ann", input({ parentId: year }))).ok).toBe(true);
    expect((await createGoal(db, "ann", input({ parentId: month }))).ok).toBe(false);
  });

  it("keeps smaller goals when their parent is deleted", async () => {
    const year = await add("ann", { kind: "year", startDate: "2026-01-01", endDate: "2026-12-31" });
    const month = await add("ann", { parentId: year });
    await deleteGoal(db, "ann", year);
    expect((await read("ann", month))?.goal.parentId).toBeNull();
  });

  it("carries an unfinished goal over without losing what was logged", async () => {
    const id = await add("ann", { metric: "count", target: 10 });
    await setLog(db, "ann", id, "2026-06-20", 7, TODAY);
    await carryOver(db, "ann", id, "2026-07-02");
    const entry = (await read("ann", id))!;
    expect(entry.goal).toMatchObject({ startDate: "2026-06-01", endDate: "2026-07-31" });
    expect(getProgress(entry, "2026-07-02").actual).toBe(7);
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
