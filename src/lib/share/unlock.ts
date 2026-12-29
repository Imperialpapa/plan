/**
 * Getting at the shared copy with a password. Usually the password opens the
 * copy's key, and that's all there is to it. After a reset by mail it doesn't:
 * the copy is still locked with the password from before. Whatever happens
 * here, a copy that can't be opened is never thrown away.
 */
import { type DeviceState, newShare, type Share, startOver, withLocked, withoutShare } from "../device/state";
import { getState, update } from "../device/store";
import * as api from "./api";
import { type FoundCopy, type LockedCopy, reasonOf, ShareError } from "./api";
import { type SharedCopy, writeCopy } from "./copy";
import {
  createCopyKey,
  decryptCopy,
  digest,
  encryptCopy,
  keysFromPassword,
  openCopyKey,
  openCopyKeyWithLink,
  replaceCopyKey,
} from "./crypto";
import { finishSharing, inTurn, readShared, signsIn, sync, takeIn, updateShare } from "./sync";

/** Another device can always be faster, but not this many times in a row. */
const ROUNDS = 6;

type Account = { userId: string; email: string };
type Keys = Pick<Share, "key" | "protectedKey">;
type Sharing = DeviceState & { share: Share };

const isWrong = () => null;

/** What the copy holds, if this is its key. */
const openWith = async (key: CryptoKey, userId: string, { data, version }: FoundCopy) =>
  data ? decryptCopy(key, data, userId, version).catch(isWrong) : null;

/**
 * The device as it takes part in the account's sharing. `firstVersion` tells
 * whether the copy is still the one it knew, only with another password.
 */
function join(state: DeviceState, { userId, email }: Account, keys: Keys, firstVersion = 1, sharesNew = false): Sharing {
  const { share } = state;
  if (share?.userId === userId) {
    return { ...state, share: { ...(share.version < firstVersion ? startOver(share) : share), ...keys, needsLogin: false } };
  }
  const fresh = newShare({ userId, email, ...keys, sharesNew: { value: sharesNew, at: 0 } });
  // The same email again is the same person with a new account. Anyone else is asked about the goals first.
  return { ...(share?.email === email ? state : withoutShare(state)), share: fresh };
}

type Renewal = { base: number; loginSecret: string | null; setsAside: boolean };

/** Sends what the device shares, encrypted with a new key. Null when another device was faster. */
async function sendAnew({ goals, share }: Sharing, renewal: Renewal, recovery: api.FoundCopy["recovery"] | null) {
  const { userId, key, protectedKey, removed } = share;
  const { text, ids } = writeCopy(goals, share.sharesNew, share.others);
  const data = await encryptCopy(key, text, userId, renewal.base + 1);
  const version = await api.replaceCopy(userId, { ...renewal, protectedKey, data, recovery: recovery ?? null });
  if (version === null) return null;
  const fingerprint = await digest(text);
  /** Where the device stands after that. */
  return (now: Share): Share => ({
    ...{ ...now, version, digest: fingerprint, known: ids, hasRecovery: Boolean(recovery) },
    removed: now.removed.filter((id) => !removed.includes(id)),
  });
}

/* ---- After logging in ---- */

/** Takes part in the sharing with the password the person just logged in with. */
export async function enter(account: Account, guard: CryptoKey): Promise<void> {
  const { userId } = account;
  const opened = await inTurn(async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const found = await api.fetchCopy(userId, 0);
      const share = getState()?.share;
      const mine = share?.userId === userId ? share : null;
      const known = mine && (await openWith(mine.key, userId, found));
      // The password may be one from before, and this device may have an earlier key. Afterwards it no longer has it.
      const locked = found.locked
        ? await openLocked(userId, async ({ protectedKey }) => [
            mine?.key ?? null,
            await openCopyKey(guard, protectedKey, userId).catch(isWrong),
          ]).catch((error) => {
            // From a newer version of the app. That is no reason not to log in.
            if (reasonOf(error) === "unreadable") return [];
            throw error;
          })
        : [];
      const finish = (state: Sharing) => putBack(state, locked, mine);

      const key = found.protectedKey ? await openCopyKey(guard, found.protectedKey, userId).catch(isWrong) : null;
      if (key || !found.version) {
        const keys = key ? { key, protectedKey: found.protectedKey! } : await createCopyKey(guard, userId);
        await update((state) => {
          // Nothing is shared by itself until the copy says what the person chose.
          const next = join(state, account, keys, found.firstVersion);
          return finish({ ...next, share: { ...next.share, ...signsIn(found) } });
        });
        return locked;
      }

      // The password was reset by mail. If this device has the key, it locks the copy with the new password. Otherwise
      // the copy stays as it is for whoever can open it later, and a new one begins.
      const setsAside = !mine || known === null;
      const firstVersion = setsAside ? found.version + 1 : found.firstVersion;
      if (!setsAside) await takeIn(userId, known, found.version);
      const { recovery, ...keys } = setsAside
        ? { ...(await createCopyKey(guard, userId)), recovery: null }
        : await replaceCopyKey(guard, userId, mine.key, found.recovery);
      const settle = await sendAnew(
        join(getState()!, account, keys, firstVersion, true),
        { base: found.version, loginSecret: null, setsAside },
        recovery,
      );
      if (!settle) continue;
      await update((state) => {
        const next = join(state, account, keys, firstVersion, true);
        return finish({ ...next, share: { ...settle(next.share), locked: (found.locked ?? 0) + (setsAside ? 1 : 0) } });
      });
      return locked;
    }
    throw new ShareError("failed");
  });
  await sync();
  // If this fails, they are still there, and the app says so.
  await clearLocked(userId, opened).catch(() => undefined);
}

/* ---- Changing the password ---- */

/** Sets a new password on a device that is logged in. It doesn't take the old one: the device has the key. */
export async function changePassword(password: string): Promise<void> {
  const { email } = getShare();
  const { loginSecret, guard } = await keysFromPassword(email, password);
  await inTurn(async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { userId, key } = getShare();
      const found = await api.fetchCopy(userId, 0);
      if (found.protectedKey) {
        const next = await openCopyKey(guard, found.protectedKey, userId).catch(isWrong);
        if (next) {
          // It is this password already. An earlier try went through, and only the answer didn't arrive.
          const keys = { key: next, protectedKey: found.protectedKey };
          return void (await update((state) => join(state, { userId, email }, keys, found.firstVersion)));
        }
        const text = await openWith(key, userId, found);
        if (text === null) throw new ShareError("login");
        await takeIn(userId, text, found.version);
      }
      const { recovery, ...keys } = await replaceCopyKey(guard, userId, key, found.recovery);
      const next = join(getState()!, { userId, email }, keys);
      const settle = await sendAnew(next, { base: found.version, loginSecret, setsAside: false }, recovery);
      if (settle) return void (await updateShare(userId, (_, now) => ({ share: settle({ ...now, ...keys }) })));
    }
    throw new ShareError("failed");
  });
  await sync();
}

function getShare(): Share {
  const share = getState()?.share;
  if (!share) throw new ShareError("login");
  return share;
}

/** Makes sure that this password brings back everything the device shares. */
export async function provePassword(password: string): Promise<void> {
  await finishSharing();
  const { userId, email } = getShare();
  const { guard } = await keysFromPassword(email, password);
  const found = await api.fetchCopy(userId, 0);
  const key = await openCopyKey(guard, found.protectedKey ?? "", userId).catch(isWrong);
  if (!key) throw new ShareError("password");
  const text = await openWith(key, userId, found);
  if (text === null) throw new ShareError("failed");
  const inCopy = new Set((await readShared(text)).copy.goals.map(({ id }) => id));
  const { goals } = getState()!;
  for (const { id, isShared } of goals.values()) if (isShared && !inCopy.has(id)) throw new ShareError("failed");
}

/* ---- Copies that wait for an earlier password ---- */

/** `isOwn` when this device had the key to it. */
type Opened = { id: string; version: number; copy: SharedCopy; isOwn: boolean };

/** The ones that can be opened with one of their `keysFor`: the device's own, and one from what the person has. */
async function openLocked(
  userId: string,
  keysFor: (locked: LockedCopy) => Promise<[own: CryptoKey | null, found: CryptoKey | null]>,
): Promise<Opened[]> {
  const opened: Opened[] = [];
  for (const { id, version, ...locked } of await api.listLocked(userId)) {
    const keys = await keysFor({ id, version, ...locked });
    if (keys.every((key) => key === null)) continue;
    const data = await api.fetchLocked(userId, id);
    for (const [index, key] of keys.entries()) {
      const text = key && (await openWith(key, userId, { version, data }));
      if (text === null) continue;
      opened.push({ id, version, copy: (await readShared(text)).copy, isOwn: index === 0 });
      break;
    }
  }
  return opened;
}

/** Brings their goals back among the shared ones. `mine` is where the device stood before. */
const putBack = (state: Sharing, opened: Opened[], mine: Share | null): DeviceState =>
  opened.reduce<DeviceState>((all, { copy, isOwn, version }) => {
    const known = mine && isOwn && version >= mine.version ? mine.known : [];
    return withLocked(all, all.share!, copy, known);
  }, state);

/**
 * Deletes them from the server. Their goals have to be on this device by now,
 * and nothing is deleted before the shared copy has them as well.
 */
async function clearLocked(userId: string, opened: Opened[]) {
  if (!opened.length) return;
  await finishSharing();
  for (const { id } of opened) await api.deleteLocked(userId, id);
  await updateShare(userId, (_, share) => ({ share: { ...share, locked: Math.max(0, share.locked - opened.length) } }));
}

/** Tells how many goals there were. */
async function bringBack(userId: string, opened: Opened[]): Promise<number> {
  const { share } = await updateShare(userId, (state, share) => putBack({ ...state, share }, opened, null));
  // Logged out in another tab just now, so the goals didn't get here.
  if (share?.userId !== userId) throw new ShareError("login");
  await clearLocked(userId, opened);
  return opened.reduce((count, { copy }) => count + copy.goals.length, 0);
}

export async function openWithEarlierPassword(password: string): Promise<number> {
  const { userId, email } = getShare();
  const { guard } = await keysFromPassword(email, password);
  const opened = await openLocked(userId, async ({ protectedKey }) => [
    null,
    await openCopyKey(guard, protectedKey, userId).catch(isWrong),
  ]);
  if (!opened.length) throw new ShareError("password");
  return bringBack(userId, opened);
}

export async function openWithLink(code: string): Promise<number> {
  const { userId } = getShare();
  const opened = await openLocked(userId, async ({ recovery }) => [
    null,
    recovery ? await openCopyKeyWithLink(code, recovery, userId).catch(isWrong) : null,
  ]);
  if (!opened.length) throw new ShareError("link");
  return bringBack(userId, opened);
}

/** Gives up on what is in them. */
export async function deleteLocked(): Promise<void> {
  const { userId } = getShare();
  for (const { id } of await api.listLocked(userId)) await api.deleteLocked(userId, id);
  await updateShare(userId, (_, share) => ({ share: { ...share, locked: 0 } }));
}
