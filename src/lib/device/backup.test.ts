import { describe, expect, it } from "vitest";
import { bringIn, readBackup, writeBackup } from "./backup";
import type { Goals, StoredGoal } from "./goals";
import { EMPTY, type Share } from "./state";

const goal = (n: number, over: Partial<StoredGoal> = {}): StoredGoal => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  kind: "month",
  title: `Goal ${n}`,
  note: "",
  parentId: null,
  startDate: "2026-06-01",
  endDate: "2026-06-30",
  repeatDays: 0,
  metric: "count",
  target: 10,
  unit: "km",
  closedOn: null,
  createdAt: 10,
  changedAt: 10,
  logs: { "2026-06-02": { amount: 3, at: 20 } },
  isShared: null,
  ...over,
});
const goalsOf = (...all: StoredGoal[]): Goals => new Map(all.map((g) => [g.id, g]));

describe("a backup file", () => {
  it("brings everything back on an empty device", () => {
    const goals = goalsOf(goal(1), goal(2, { isShared: false, closedOn: "2026-06-20" }));
    const state = bringIn(EMPTY, readBackup(writeBackup(goals)));
    expect(state.goals).toEqual(goals);
    // Whatever is changed next has to count as later.
    expect(state.clock).toBe(20);
  });

  it("does not undo what was changed since", () => {
    const before = goal(1);
    const now = goal(1, { title: "Renamed", changedAt: 50, logs: { ...before.logs, "2026-06-03": { amount: 1, at: 51 } } });
    const state = { ...EMPTY, goals: goalsOf(now) };
    expect(bringIn(state, [before]).goals.get(now.id)).toBe(now);
  });

  it("never shares a goal that was kept to one device", () => {
    const share = { sharesNew: { value: true, at: 1 }, removed: [], others: [] } as unknown as Share;
    const state = bringIn({ ...EMPTY, share }, [goal(1), goal(2, { isShared: false })]);
    expect([...state.goals.values()].map((g) => g.isShared)).toEqual([true, false]);
    const careful = { ...share, sharesNew: { value: false, at: 1 } };
    expect([...bringIn({ ...EMPTY, share: careful }, [goal(1)]).goals.values()][0].isShared).toBe(false);
  });

  it("is refused when it is something else", () => {
    for (const text of ["", "hello", "{}", "[]", '{"app":"other","format":1,"goals":[]}']) {
      expect(() => readBackup(text)).toThrow();
    }
  });
});
