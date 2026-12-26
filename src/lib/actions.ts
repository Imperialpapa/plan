"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isDate } from "./dates";
import { getDb } from "./db";
import { amountSchema, type GoalErrors, parseGoalInput } from "./goal-input";
import { getToday, requireUser } from "./session";
import * as store from "./store";

/*
 * Anyone can call these with any arguments, so each one checks who is asking
 * and what they sent. The store then limits every change to that person.
 */

async function getContext() {
  const user = await requireUser();
  const [db, today] = await Promise.all([getDb(), getToday()]);
  return { db, today, userId: user.id };
}

const isId = (value: unknown): value is string => z.uuid().safeParse(value).success;

export async function setLogAction(goalId: string, date: string, amount: number) {
  const { db, userId, today } = await getContext();
  const value = amountSchema.safeParse(amount);
  if (!isId(goalId) || !isDate(date) || !value.success) return;
  await store.setLog(db, userId, goalId, date, value.data, today);
  refresh();
}

export async function addLogAction(goalId: string, date: string, amount: number) {
  const { db, userId, today } = await getContext();
  const value = amountSchema.safeParse(amount);
  if (!isId(goalId) || !isDate(date) || !value.success) return;
  await store.addLog(db, userId, goalId, date, value.data, today);
  refresh();
}

/** Marks a done-or-not goal as done today, or takes that back. */
export async function setDoneAction(goalId: string, isDone: boolean) {
  const { db, userId, today } = await getContext();
  if (!isId(goalId)) return;
  await store.setLog(db, userId, goalId, today, isDone ? 1 : 0, today);
  refresh();
}

export async function carryOverAction(goalId: string) {
  const { db, userId, today } = await getContext();
  if (!isId(goalId)) return;
  await store.carryOver(db, userId, goalId, today);
  refresh();
}

export async function setClosedAction(goalId: string, isClosed: boolean) {
  const { db, userId, today } = await getContext();
  if (!isId(goalId)) return;
  await store.setClosed(db, userId, goalId, isClosed ? today : null);
  refresh();
}

export async function deleteGoalAction(goalId: string) {
  const { db, userId } = await getContext();
  if (!isId(goalId)) return;
  await store.deleteGoal(db, userId, goalId);
  redirect("/plans");
}

export async function addTaskAction(title: string, date: string) {
  return saveGoalAction(null, {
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
}

export type SaveGoalResult = { ok: true; id: string } | { ok: false; errors: GoalErrors & { form?: string } };

export async function saveGoalAction(goalId: string | null, value: unknown): Promise<SaveGoalResult> {
  const { db, userId } = await getContext();
  const parsed = parseGoalInput(value);
  if (!parsed.ok) return parsed;
  if (goalId !== null && !isId(goalId)) return { ok: false, errors: { form: "notFound" } };

  const result = goalId
    ? await store.updateGoal(db, userId, goalId, parsed.input)
    : await store.createGoal(db, userId, parsed.input);
  if (!result.ok) {
    return { ok: false, errors: result.reason === "parent" ? { parent: "invalid" } : { form: result.reason } };
  }
  refresh();
  return result;
}
