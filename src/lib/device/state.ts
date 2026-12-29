import {
  latestIn,
  mergeCopy,
  mergeGoal,
  mergeSharesNew,
  othersIn,
  type SharedCopy,
  type SharedGoal,
  type SharesNew,
} from "../share/copy";
import { type Goals, shareEach } from "./goals";

/** The account this device shares goals through, and where the two stand. */
export type Share = {
  userId: string;
  email: string;
  /** Encrypts and opens the shared copy. */
  key: CryptoKey;
  /** The same key, protected by the password. Sent along with the first copy. */
  protectedKey: string;
  /** The shared copy as this device last saw it: its number, a digest of its text and the goals in it. */
  version: number;
  digest: string;
  known: string[];
  /** Goals deleted or made private here that the shared copy may still hold. */
  removed: string[];
  /** Goals in the shared copy that this device has a private version of. */
  others: SharedGoal[];
  sharesNew: SharesNew;
  /** The server no longer accepts this device's login. */
  needsLogin: boolean;
  /** There is a link that opens the copy without the password. */
  hasRecovery: boolean;
  /** How many copies on the server wait for an earlier password. */
  locked: number;
};

type Account = Pick<Share, "userId" | "email" | "key" | "protectedKey" | "sharesNew">;

/** Where a device stands that has seen nothing of the shared copy yet. */
const UNSEEN = { version: 0, digest: "", known: [], others: [] };
/** Missing on devices that have been sharing since before 30 December 2026. */
export const ADDED_LATER = { hasRecovery: false, locked: 0 };

export const newShare = (account: Account): Share => ({
  ...account,
  ...UNSEEN,
  ...ADDED_LATER,
  removed: [],
  needsLogin: false,
});

/**
 * For a copy that isn't the one this device knew. A goal that is missing from
 * it wasn't necessarily deleted, so nothing may be concluded from before.
 */
export const startOver = (share: Share): Share => ({ ...share, ...UNSEEN });

/** The app used to keep plans on the server. These were moved here, but the account and its plans are still there. */
export type OldCopy = { userId: string; email: string; count: number };

/** Everything the app keeps on this device. */
export type DeviceState = {
  goals: Goals;
  share: Share | null;
  oldCopy: OldCopy | null;
  /** The latest moment anything was changed, on this device or on one it shares with. */
  clock: number;
};

export const EMPTY: DeviceState = { goals: new Map(), share: null, oldCopy: null, clock: 0 };

/**
 * Takes over goals the person changed. The ones that are no longer shared are
 * noted, so that the shared copy and the other devices drop them too.
 */
export function withGoals(state: DeviceState, goals: Goals): DeviceState {
  if (goals === state.goals) return state;
  const { share } = state;
  if (!share) return { ...state, goals };
  const isShared = (all: Goals, id: string) => all.get(id)?.isShared === true;
  const removed = new Set(share.removed.filter((id) => !isShared(goals, id)));
  for (const id of state.goals.keys()) if (isShared(state.goals, id) && !isShared(goals, id)) removed.add(id);

  // Without a private version in the way, the one the other devices share comes in.
  const isApart = ({ id }: SharedGoal) => goals.get(id)?.isShared === false;
  const next = new Map(goals);
  for (const theirs of share.others.filter((goal) => !isApart(goal))) {
    const mine = goals.get(theirs.id);
    next.set(theirs.id, { ...(mine ? mergeGoal(mine, theirs) : theirs), isShared: true });
  }
  return { ...state, goals: next, share: { ...share, removed: [...removed], others: share.others.filter(isApart) } };
}

/** Shares every goal, or takes all of them back to this device. */
export function withAllShared(state: DeviceState, isShared: boolean): DeviceState {
  const all = withGoals(state, shareEach(state.goals, () => true));
  // By now this device has everything the copy holds, so nothing is lost when all of it is taken out of there.
  return isShared ? all : withGoals(all, shareEach(all.goals, () => false));
}

/** Takes in a version of the shared copy that came from the server. `digest` is the one of its text. */
export function withCopy(state: DeviceState, share: Share, copy: SharedCopy, version: number, digest: string): DeviceState {
  const ids = copy.goals.map((goal) => goal.id);
  // An older version than the one seen before says nothing about what was removed since.
  const known = version < share.version ? [] : share.known;
  return {
    ...state,
    goals: mergeCopy(state.goals, copy, known, share.removed),
    clock: Math.max(state.clock, latestIn(copy)),
    share: {
      ...share,
      version,
      digest,
      known: ids,
      removed: share.removed.filter((id) => ids.includes(id)),
      others: othersIn(copy, state.goals, share.removed),
      sharesNew: mergeSharesNew(share.sharesNew, copy.sharesNew),
    },
  };
}

/**
 * Takes in a copy from before the password was reset. Whatever it holds is
 * shared again, unless it was deleted here since or has a private version.
 * `known` is what this device knew of that copy.
 */
export function withLocked(state: DeviceState, share: Share, copy: SharedCopy, known: string[]): DeviceState {
  const others = new Map(share.others.map((goal) => [goal.id, goal]));
  for (const theirs of othersIn(copy, state.goals, share.removed)) {
    const other = others.get(theirs.id);
    others.set(theirs.id, other ? mergeGoal({ ...other, isShared: true }, theirs) : theirs);
  }
  return {
    ...state,
    goals: mergeCopy(state.goals, copy, known, share.removed),
    clock: Math.max(state.clock, latestIn(copy)),
    share: { ...share, others: [...others.values()], sharesNew: mergeSharesNew(share.sharesNew, copy.sharesNew) },
  };
}

/**
 * Stops sharing on this device. The goals stay and are undecided again, except
 * the ones the person explicitly kept to this device.
 */
export const withoutShare = (state: DeviceState): DeviceState => ({
  ...state,
  share: null,
  goals: shareEach(state.goals, (goal) => (goal.isShared ? null : goal.isShared)),
});

/** How many goals are shared, on this device only, or not decided on. */
export function countGoals(goals: Goals) {
  const count = { shared: 0, here: 0, undecided: 0 };
  for (const { isShared } of goals.values()) count[isShared === null ? "undecided" : isShared ? "shared" : "here"]++;
  return count;
}
