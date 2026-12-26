/**
 * What the person can do to their plans. Everything is saved on this device.
 * Goals that are shared are sent on by themselves afterwards (see share/sync).
 */
import { isDate } from "../dates";
import { type GoalErrors, parseGoalInput } from "../goal-input";
import * as change from "./goals";
import type { Goals, Saved } from "./goals";
import { withGoals } from "./state";
import { update } from "./store";
import { getToday } from "./today";

const changeGoals = (run: (goals: Goals, at: number) => Goals) =>
  update((state, at) => withGoals(state, run(state.goals, at)));

export async function setLog(goalId: string, date: string, amount: number) {
  if (isDate(date)) await changeGoals((goals, at) => change.setLog(goals, goalId, date, amount, getToday(), at));
}

export async function addLog(goalId: string, date: string, amount: number) {
  if (isDate(date)) await changeGoals((goals, at) => change.addLog(goals, goalId, date, amount, getToday(), at));
}

/** Marks a done-or-not goal as done today, or takes that back. */
export const setDone = (goalId: string, isDone: boolean) => setLog(goalId, getToday(), isDone ? 1 : 0);

export const carryOver = (goalId: string) =>
  changeGoals((goals, at) => change.carryOver(goals, goalId, getToday(), at));

export const setClosed = (goalId: string, isClosed: boolean) =>
  changeGoals((goals, at) => change.setClosed(goals, goalId, isClosed ? getToday() : null, at));

export const deleteGoal = (goalId: string) => changeGoals((goals, at) => change.deleteGoal(goals, goalId, at));

export type SaveResult = { ok: true } | { ok: false; errors: GoalErrors & { form?: string } };

export type GoalToSave = { id: string; isNew: boolean };

/**
 * Adds a goal, or changes the one with this id. `isShared` is the person's
 * choice in the form. Without one, a new goal follows the answer they gave for
 * new goals, and an existing one stays as it is.
 */
export async function saveGoal({ id, isNew }: GoalToSave, value: unknown, isShared?: boolean): Promise<SaveResult> {
  const parsed = parseGoalInput(value);
  if (!parsed.ok) return parsed;
  const { input } = parsed;

  const attempt: { result?: Saved } = {};
  await update((state, at) => {
    const share = state.share ? (isShared ?? state.share.sharesNew.value) : null;
    const result = isNew
      ? change.createGoal(state.goals, input, { id, isShared: share }, at)
      : change.updateGoal(state.goals, id, input, at);
    attempt.result = result;
    if (!result.ok) return state;
    const isMoving = state.share && isShared !== undefined && result.goals.get(id)?.isShared !== isShared;
    return withGoals(state, isMoving ? change.setShared(result.goals, id, isShared) : result.goals);
  });

  const { result } = attempt;
  if (!result?.ok) {
    return { ok: false, errors: result?.reason === "parent" ? { parent: "invalid" } : { form: result?.reason } };
  }
  if (isNew) askToKeep();
  return { ok: true };
}

export const addTask = (title: string, date: string) =>
  saveGoal({ id: crypto.randomUUID(), isNew: true }, {
    kind: "day",
    title,
    note: "",
    parentId: null,
    startDate: date,
    endDate: date,
    repeatDays: 0,
    metric: "check",
    target: null,
    unit: "",
  });

/** Asks the browser not to clear the plans when the device runs low on space. It may say no. */
function askToKeep() {
  void navigator.storage?.persisted?.().then((isKept) => isKept || navigator.storage.persist());
}
