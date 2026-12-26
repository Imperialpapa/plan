import { describe, expect, it } from "vitest";
import { deleteGoal, type Goals, setShared, type StoredGoal } from "./goals";
import { countGoals, type DeviceState, EMPTY, type Share, withGoals, withoutShare } from "./state";

const goal = (id: string, isShared: boolean | null) => ({ id, isShared, parentId: null, logs: {} }) as unknown as StoredGoal;
const goals: Goals = new Map([goal("a", true), goal("b", false), goal("c", true)].map((g) => [g.id, g]));
const share = { userId: "u", removed: [] as string[], others: [] as Share["others"] } as Share;
const state: DeviceState = { ...EMPTY, goals, share };

describe("noting what the other devices should drop", () => {
  it("lists goals that were deleted or made private", () => {
    const once = withGoals(state, deleteGoal(state.goals, "a", 1));
    expect(once.share?.removed).toEqual(["a"]);
    const twice = withGoals(once, setShared(once.goals, "c", false));
    expect(twice.share?.removed).toEqual(["a", "c"]);
  });

  it("forgets it when the goal is shared again", () => {
    const hidden = withGoals(state, setShared(state.goals, "a", false));
    expect(withGoals(hidden, setShared(hidden.goals, "a", true)).share?.removed).toEqual([]);
  });

  it("has nothing to note for private goals or without an account", () => {
    expect(withGoals(state, deleteGoal(state.goals, "b", 1)).share?.removed).toEqual([]);
    expect(withGoals({ ...state, share: null }, deleteGoal(state.goals, "a", 1)).share).toBeNull();
    expect(withGoals(state, state.goals)).toBe(state);
  });
});

describe("leaving an account", () => {
  it("keeps the goals, and remembers which ones were meant for this device only", () => {
    const left = withoutShare(state);
    expect(left.share).toBeNull();
    expect([...left.goals.values()].map((g) => [g.id, g.isShared])).toEqual([["a", null], ["b", false], ["c", null]]);
    expect(countGoals(state.goals)).toEqual({ shared: 2, here: 1, undecided: 0 });
    expect(countGoals(left.goals)).toEqual({ shared: 0, here: 1, undecided: 2 });
  });
});
