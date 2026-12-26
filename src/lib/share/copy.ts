/**
 * The shared copy: what one person's devices have in common. It holds the
 * goals they chose to share and nothing about the others. A device encrypts it
 * before sending it, and merges what the other devices sent into its own goals.
 */
import { z } from "zod";
import { isDate } from "../dates";
import type { Goals, StoredGoal } from "../device/goals";
import { KINDS, METRICS } from "../plan";

/** Goes up when an older version of the app could no longer read what this one writes. */
const FORMAT = 1;

const day = z.string().refine(isDate);
const stamp = z.number().int().min(0);

export const sharedGoalSchema = z.object({
  id: z.uuid(),
  kind: z.enum(KINDS),
  title: z.string(),
  note: z.string(),
  parentId: z.uuid().nullable(),
  startDate: day,
  endDate: day,
  repeatDays: z.number().int().min(0).max(127),
  metric: z.enum(METRICS),
  target: z.number().positive().nullable(),
  unit: z.string(),
  closedOn: day.nullable(),
  createdAt: stamp,
  changedAt: stamp,
  logs: z.record(day, z.object({ amount: z.number().min(0), at: stamp })),
});
export type SharedGoal = z.output<typeof sharedGoalSchema>;

const copySchema = z.object({
  format: z.literal(FORMAT),
  goals: z.array(sharedGoalSchema),
  sharesNew: z.object({ value: z.boolean(), at: stamp }),
});
export type SharedCopy = z.output<typeof copySchema>;

/** A person's standing answer to "should a new goal be shared?" and when they gave it. */
export type SharesNew = SharedCopy["sharesNew"];

/** Leaves out what only matters on this device, and always puts the rest in the same order. */
function toShared(goal: SharedGoal): SharedGoal {
  return {
    id: goal.id,
    kind: goal.kind,
    title: goal.title,
    note: goal.note,
    parentId: goal.parentId,
    startDate: goal.startDate,
    endDate: goal.endDate,
    repeatDays: goal.repeatDays,
    metric: goal.metric,
    target: goal.target,
    unit: goal.unit,
    closedOn: goal.closedOn,
    createdAt: goal.createdAt,
    changedAt: goal.changedAt,
    logs: Object.fromEntries(Object.entries(goal.logs).sort(([a], [b]) => (a < b ? -1 : 1))),
  };
}

export type WrittenCopy = { text: string; ids: string[] };

/**
 * The same goals always give the same text, so two copies can be compared.
 * `others` stay in it as they are, see `othersIn`.
 */
export function writeCopy(goals: Goals, sharesNew: SharesNew, others: SharedGoal[] = []): WrittenCopy {
  const own = [...goals.values()].filter((goal) => goal.isShared);
  const shared = [...own, ...others].sort((a, b) => (a.id < b.id ? -1 : 1));
  const copy: SharedCopy = {
    format: FORMAT,
    goals: shared.map(toShared),
    sharesNew: { value: sharesNew.value, at: sharesNew.at },
  };
  return { text: JSON.stringify(copy), ids: shared.map((goal) => goal.id) };
}

/** Fails on anything this version of the app doesn't fully understand, so that it is never overwritten. */
export const readCopy = (text: string): SharedCopy => copySchema.parse(JSON.parse(text));

/** The text this version of the app would have written for the same copy. */
export const rewrite = ({ goals, sharesNew }: SharedCopy): WrittenCopy =>
  writeCopy(new Map(goals.map((goal) => [goal.id, { ...goal, isShared: true }])), sharesNew);

/** The latest moment anything in it was changed. */
export const latestIn = (copy: SharedCopy): number =>
  Math.max(
    copy.sharesNew.at,
    ...copy.goals.map((goal) => Object.values(goal.logs).reduce((latest, log) => Math.max(latest, log.at), goal.changedAt)),
  );

const withoutLogs = (goal: SharedGoal) => JSON.stringify({ ...goal, logs: null });

/**
 * The same goal from two places: later changes win. At the very same moment
 * every device has to pick the same one, so the text decides. Gives back `mine`
 * itself when there is nothing new in the other.
 */
export function mergeGoal(mine: StoredGoal, theirs: SharedGoal): StoredGoal {
  const isTheirsNewer =
    theirs.changedAt === mine.changedAt
      ? withoutLogs(toShared(theirs)) > withoutLogs(toShared(mine))
      : theirs.changedAt > mine.changedAt;
  const newLogs = Object.entries(theirs.logs).filter(([date, log]) => {
    const own = mine.logs[date];
    return !own || log.at > own.at || (log.at === own.at && log.amount > own.amount);
  });
  if (!isTheirsNewer && newLogs.length === 0) return mine;
  const { isShared } = mine;
  return { ...(isTheirsNewer ? theirs : mine), logs: { ...mine.logs, ...Object.fromEntries(newLogs) }, isShared };
}

/**
 * Goals in the copy that this device has a private version of, for example
 * because the person brought the same plans to two devices and shares them on
 * only one. Neither version touches the other, so this device has to leave
 * theirs in the copy when it writes a new one.
 */
export function othersIn(copy: SharedCopy, goals: Goals, removed: string[]): SharedGoal[] {
  return copy.goals.filter(({ id }) => goals.get(id)?.isShared === false && !removed.includes(id));
}

const isSame = (a: Goals, b: Goals) => a.size === b.size && [...a].every(([id, goal]) => b.get(id) === goal);

/**
 * Brings the shared copy into the goals on this device.
 * `known` are the goals it held when this device last saw it, and `removed`
 * the ones deleted or made private here that it may still hold.
 */
export function mergeCopy(goals: Goals, copy: SharedCopy, known: Iterable<string>, removed: Iterable<string>): Goals {
  const next = new Map(goals);
  const inCopy = new Set(copy.goals.map((goal) => goal.id));
  // It was there before and is gone now, so another device took it away.
  for (const id of known) if (!inCopy.has(id) && goals.get(id)?.isShared) next.delete(id);

  const gone = new Set(removed);
  for (const theirs of copy.goals) {
    const mine = goals.get(theirs.id);
    if (gone.has(theirs.id) || mine?.isShared === false) continue;
    const merged = mine ? mergeGoal(mine, theirs) : theirs;
    if (merged !== mine || !mine.isShared) next.set(theirs.id, { ...merged, isShared: true });
  }
  return isSame(goals, next) ? goals : next;
}

export const mergeSharesNew = (mine: SharesNew, theirs: SharesNew): SharesNew => (theirs.at > mine.at ? theirs : mine);
