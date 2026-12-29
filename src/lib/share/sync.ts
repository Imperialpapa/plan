/**
 * Keeps this device and the shared copy in step. Does nothing at all until the
 * person has an account.
 */
import { useSyncExternalStore } from "react";
import { type DeviceState, type Share, startOver, withCopy } from "../device/state";
import { getState, load, subscribe, update } from "../device/store";
import { fetchCopy, type FoundCopy, reasonOf, type Reason, sendCopy, ShareError } from "./api";
import { readCopy, rewrite, writeCopy } from "./copy";
import { decryptCopy, digest, encryptCopy } from "./crypto";

/** Changes made right after one another go out together. */
const PAUSE_MS = 1000;
/** How often to look for changes from other devices, while the person is using the app. */
const LOOK_MS = 25_000;
const IN_USE_MS = 3 * 60_000;

/* ---- How it is going, for the settings page ---- */

export type SyncStatus = "done" | Reason;
let status: SyncStatus = "done";
const watchers = new Set<() => void>();

function report(next: SyncStatus) {
  if (next === status) return;
  status = next;
  for (const watcher of watchers) watcher();
}
const getStatus = () => status;
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};
export const useSyncStatus = () => useSyncExternalStore(watch, getStatus, getStatus);

/* ---- One exchange with the server ---- */

/** Changes where this device stands with its account, unless the person has left that account meanwhile. */
export const updateShare = (userId: string, change: (state: DeviceState, share: Share) => Partial<DeviceState>) =>
  update((state) => (state.share?.userId === userId ? { ...state, ...change(state, state.share) } : state));

/** What the server says about the copy besides its contents. */
export const signsIn = ({ recovery, locked = 0 }: FoundCopy) => ({ hasRecovery: Boolean(recovery), locked });

/** Fetches what other devices changed and merges it in. */
async function pull({ userId, key, version, hasRecovery, locked }: Share) {
  const found = await fetchCopy(userId, version);
  const signs = signsIn(found);
  if (signs.hasRecovery !== hasRecovery || signs.locked !== locked) {
    await updateShare(userId, (_, share) => ({ share: { ...share, ...signs } }));
  }
  if (found.version === 0) {
    // There is no copy, or no longer. The next round sends one.
    await updateShare(userId, (_, share) => ({ share: startOver(share) }));
    return;
  }
  if (!found.data) return;
  const text = await decryptCopy(key, found.data, userId, found.version).catch(() => {
    // Another device gave the copy a new key. Logging in again gets it.
    throw new ShareError("login");
  });
  await takeIn(userId, text, found.version);
}

/** Merges a version of the copy into the goals on this device. */
export async function takeIn(userId: string, text: string, version: number) {
  const { copy, fingerprint } = await readShared(text);
  await updateShare(userId, (state, share) => withCopy(state, share, copy, version, fingerprint));
}

export async function readShared(text: string) {
  try {
    const copy = readCopy(text);
    return { copy, fingerprint: await digest(rewrite(copy).text) };
  } catch {
    throw new ShareError("unreadable");
  }
}

/** The goals and the answer for new goals as they were when the server last had all of it. */
let settled: Pick<DeviceState, "goals"> & Pick<Share, "sharesNew"> | undefined;

async function exchange(isLeaving: boolean) {
  let isCaughtUp = false;
  // Another device can always be faster, but not this many times in a row.
  for (let round = 0; round < 6; round++) {
    const { goals, share } = getState()!;
    if (!share || share.needsLogin) return;
    const { text, ids } = writeCopy(goals, share.sharesNew, share.others);
    const fingerprint = await digest(text);

    if (fingerprint !== share.digest) {
      const { userId, key, protectedKey, version: base, removed } = share;
      const data = await encryptCopy(key, text, userId, base + 1);
      const version = await sendCopy(userId, { base, protectedKey, data }, isLeaving);
      if (version !== null) {
        settled = { goals, sharesNew: share.sharesNew };
        await updateShare(userId, (_, now) => ({
          share: {
            ...now,
            version,
            digest: fingerprint,
            known: ids,
            // Goals removed while this was on its way have to wait for the next time.
            removed: now.removed.filter((id) => !removed.includes(id)),
          },
        }));
        return;
      }
    } else if (isCaughtUp) {
      settled = { goals, sharesNew: share.sharesNew };
      return;
    }
    await pull(share);
    isCaughtUp = true;
  }
  throw new ShareError("failed");
}

/** With several tabs open, they take turns. */
export async function inTurn<T>(run: () => Promise<T>): Promise<T> {
  return navigator.locks.request("plan-share", run);
}

let running: Promise<void> | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let lastRun = 0;

/** Brings this device and the shared copy in step now. Never throws; the status says how it went. */
export function sync({ isLeaving = false } = {}): Promise<void> {
  clearTimeout(timer);
  running ??= (async () => {
    await load();
    const share = getState()?.share;
    if (!share || share.needsLogin) return;
    lastRun = Date.now();
    try {
      await inTurn(() => exchange(isLeaving));
      report("done");
    } catch (error) {
      const reason = reasonOf(error);
      if (reason === "login") {
        // Unless the person has logged in again meanwhile, in another tab.
        await updateShare(share.userId, (_, now) =>
          now.protectedKey === share.protectedKey ? { share: { ...now, needsLogin: true } } : {},
        );
      }
      report(reason);
    }
  })().finally(() => {
    running = undefined;
    if (status === "done" && hasUnsent()) schedule();
  });
  return running;
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => void sync(), PAUSE_MS);
}

/** For when the person waits for it: sends everything there is to send, or says why it can't. */
export async function finishSharing(): Promise<void> {
  await sync();
  // The one that was already running may have missed the latest change.
  if (hasUnsent()) await sync();
  if (getState()?.share?.needsLogin) throw new ShareError("login");
  if (hasUnsent()) throw new ShareError(status === "done" ? "failed" : status);
}

/** Has anything changed here that the server may not have yet? */
function hasUnsent(): boolean {
  const state = getState();
  if (!state?.share) return false;
  return settled?.goals !== state.goals || settled.sharesNew !== state.share.sharesNew;
}

/** Starts keeping in step. Returns a function that stops it. */
export function startSharing(): () => void {
  let lastUse = Date.now();
  let isStopped = false;

  const isWaiting = () => getState()?.share && !getState()?.share?.needsLogin;
  const look = () => {
    if (isWaiting() && document.visibilityState === "visible" && Date.now() - lastRun > 3000) void sync();
  };
  const onChange = () => {
    if (isWaiting() && !running && hasUnsent()) schedule();
  };
  // Even if the last attempt was only a moment ago: that one failed.
  const onOnline = () => {
    if (isWaiting()) void sync();
  };
  const onUse = () => {
    const wasAway = Date.now() - lastUse > LOOK_MS;
    lastUse = Date.now();
    if (wasAway) look();
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") look();
    // Closing the app may be the next thing that happens, so don't wait for the pause.
    else if (isWaiting() && !running && hasUnsent()) void sync({ isLeaving: true });
  };

  const stops = [
    subscribe(onChange),
    listen(document, "visibilitychange", onVisibility),
    listen(document, "pointerdown", onUse),
    listen(document, "keydown", onUse),
    listen(window, "focus", look),
    listen(window, "online", onOnline),
  ];
  const lookout = setInterval(() => {
    if (Date.now() - lastUse < IN_USE_MS) look();
  }, LOOK_MS);
  load().then(
    () => isStopped || look(),
    // The page that needs the plans says so.
    () => undefined,
  );

  return () => {
    isStopped = true;
    clearInterval(lookout);
    clearTimeout(timer);
    for (const stop of stops) stop();
  };
}

function listen(target: EventTarget, name: string, run: () => void) {
  target.addEventListener(name, run, { passive: true });
  return () => target.removeEventListener(name, run);
}
