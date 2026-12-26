/** The plans of this device as a file, and goals that come in from outside. */
import { z } from "zod";
import { mergeGoal, sharedGoalSchema } from "../share/copy";
import type { Goals, StoredGoal } from "./goals";
import { type DeviceState, withGoals } from "./state";

const backupSchema = z.object({
  app: z.literal("plan"),
  format: z.literal(1),
  goals: z.array(sharedGoalSchema.extend({ isShared: z.boolean().nullable() })),
});

export const writeBackup = (goals: Goals): string =>
  JSON.stringify({ app: "plan", format: 1, goals: [...goals.values()] } satisfies z.input<typeof backupSchema>, null, 1);

/** Fails when the text is not a backup of this app. */
export const readBackup = (text: string): StoredGoal[] => backupSchema.parse(JSON.parse(text)).goals;

/**
 * Adds goals from a backup or from the server's old storage. A goal that is
 * already here keeps its latest changes. One that was meant for a single
 * device stays that way; the others follow the answer for new goals.
 */
export function bringIn(state: DeviceState, incoming: StoredGoal[]): DeviceState {
  const goals = new Map(state.goals);
  const byDefault = state.share?.sharesNew.value ?? null;
  for (const goal of incoming) {
    const mine = goals.get(goal.id);
    goals.set(goal.id, mine ? mergeGoal(mine, goal) : { ...goal, isShared: goal.isShared === false ? false : byDefault });
  }
  const latest = incoming.flatMap((goal) => [goal.changedAt, ...Object.values(goal.logs).map((log) => log.at)]);
  return { ...withGoals(state, goals), clock: latest.reduce((a, b) => Math.max(a, b), state.clock) };
}
