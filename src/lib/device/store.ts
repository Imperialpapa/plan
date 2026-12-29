/**
 * Keeps the plans in the browser's own database (IndexedDB), on this device.
 * The app draws from a copy in memory. Every change goes through a transaction,
 * so several open tabs never overwrite each other's work.
 */
import type { StoredGoal } from "./goals";
import { ADDED_LATER, type DeviceState, EMPTY } from "./state";

const DATABASE = "plan";
const GOALS = "goals";
const SETUP = "setup";
/** The one record in SETUP. */
const KEY = "state";

/** When the database hasn't opened by then, the app says so. At times browsers leave it hanging until the page is reloaded. */
const PATIENCE_MS = 8000;

/** `revision` goes up by one with every change, to tell whether the copy in memory is current. */
type Snapshot = DeviceState & { revision: number };
type Setup = Omit<Snapshot, "goals">;

let memory: Snapshot | undefined;
let database: Promise<IDBDatabase> | undefined;
let loading: Promise<void> | undefined;
let channel: BroadcastChannel | undefined;
const listeners = new Set<() => void>();

const answer = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function connect(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(GOALS, { keyPath: "id" });
      request.result.createObjectStore(SETUP);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const forget = () => {
        database = undefined;
      };
      // Browsers drop the connection at times, for example while the app is in the background.
      db.onclose = forget;
      db.onversionchange = () => {
        db.close();
        forget();
      };
      resolve(db);
    };
  });
  database.catch(() => {
    database = undefined;
  });
  return database;
}

async function begin(mode: IDBTransactionMode): Promise<IDBTransaction> {
  const start = async () => (await connect()).transaction([GOALS, SETUP], mode);
  try {
    return await start();
  } catch {
    // The connection was lost without a word. A new one usually works.
    database = undefined;
    return start();
  }
}

async function read(tx: IDBTransaction): Promise<Snapshot> {
  const setup: Setup | undefined = await answer(tx.objectStore(SETUP).get(KEY));
  if (memory && memory.revision === setup?.revision) return memory;
  const goals: StoredGoal[] = await answer(tx.objectStore(GOALS).getAll());
  const share = setup?.share ? { ...ADDED_LATER, ...setup.share } : null;
  return { ...EMPTY, revision: 0, ...setup, share, goals: new Map(goals.map((goal) => [goal.id, goal])) };
}

/** Only what changed is written. Unchanged goals are still the same objects. */
function write(tx: IDBTransaction, before: Snapshot, after: Snapshot) {
  const store = tx.objectStore(GOALS);
  for (const [id, goal] of after.goals) if (before.goals.get(id) !== goal) store.put(goal);
  for (const id of before.goals.keys()) if (!after.goals.has(id)) store.delete(id);
  const { share, oldCopy, clock, revision } = after;
  tx.objectStore(SETUP).put({ share, oldCopy, clock, revision } satisfies Setup, KEY);
}

function show(next: Snapshot) {
  if (next.revision === memory?.revision) return;
  memory = next;
  for (const listener of listeners) listener();
}

async function refresh() {
  show(await read(await begin("readonly")));
}

/** Opens the database. The app waits for this once, before it shows any plans. */
export function load(): Promise<void> {
  loading ??= (async () => {
    const giveUp = (_: unknown, reject: (reason: Error) => void) =>
      setTimeout(() => reject(new Error("The database doesn't open.")), PATIENCE_MS);
    await Promise.race([refresh(), new Promise(giveUp)]);
    // Other tabs say when they changed something. While in the background, a tab may miss that.
    channel = new BroadcastChannel(DATABASE);
    channel.onmessage = () => void refresh();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void refresh();
    });
  })();
  return loading;
}

/** Undefined until `load` is done. */
export const getState = (): DeviceState | undefined => memory;

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Changes what is stored. `change` gets the current state and the moment to
 * date the change with, which is always later than any change made before it,
 * even when this device's clock is behind. It must not wait for anything.
 */
export async function update(change: (state: DeviceState, at: number) => DeviceState): Promise<DeviceState> {
  await load();
  const tx = await begin("readwrite");
  const saved = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("The change was not saved."));
  });
  let next: Snapshot;
  try {
    const before = await read(tx);
    const at = Math.max(Date.now(), before.clock + 1);
    const after = change(before, at);
    next = after === before ? before : { ...after, clock: Math.max(at, after.clock), revision: before.revision + 1 };
    if (next !== before) write(tx, before, next);
  } catch (error) {
    saved.catch(() => undefined);
    tx.abort();
    throw error;
  }
  await saved;
  const isNew = next.revision !== memory?.revision;
  show(next);
  if (isNew) channel?.postMessage(next.revision);
  return next;
}
