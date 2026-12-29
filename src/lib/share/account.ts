/** Making, entering and leaving an account. All of it happens only because the person asked for it. */
import { bringIn } from "../device/backup";
import { shareEach } from "../device/goals";
import { EMPTY, newShare, withAllShared, withGoals, withoutShare } from "../device/state";
import { getState, load, update } from "../device/store";
import * as api from "./api";
import { reasonOf, ShareError } from "./api";
import { createCopyKey, keysFromPassword, normalizeEmail, type PasswordKeys } from "./crypto";
import { sync } from "./sync";
import { enter, provePassword } from "./unlock";

/** `sharesNew` and `sharesExisting` are what the person chose for goals to come and for the ones they already have. */
export async function createAccount(
  email: string,
  password: string,
  { sharesNew, sharesExisting }: { sharesNew: boolean; sharesExisting: boolean },
) {
  const address = normalizeEmail(email);
  const { loginSecret, guard } = await keysFromPassword(address, password);
  await dropOldAccount();
  const userId = await api.signUp(address, loginSecret);
  const keys = await createCopyKey(guard, userId);
  await update((state, at) => ({
    ...state,
    goals: shareEach(withoutShare(state).goals, (goal) => goal.isShared ?? sharesExisting),
    share: newShare({ userId, email: address, ...keys, sharesNew: { value: sharesNew, at } }),
  }));
  await sync();
}

/**
 * Goals that were on this device before stay here for now. Unless they turn
 * out to be in the shared copy already, the app asks about them next.
 */
export async function logIn(email: string, password: string) {
  const address = normalizeEmail(email);
  const keys = await keysFromPassword(address, password);
  await dropOldAccount();
  await logInWith(address, keys);
}

export async function logInWith(email: string, { loginSecret, guard }: PasswordKeys) {
  const { userId, isOld } = await api.signIn(email, loginSecret);
  // An account from when the plans were kept on the server, with a password that was reset by mail. It can't share.
  if (isOld) await moveOldPlans();
  else await enter({ userId, email }, guard);
}

/** Sets a new password with the link from the mail, and logs in with it. */
export async function resetPassword(token: string, email: string, password: string) {
  const keys = await keysFromPassword(email, password);
  const isSet = await api.resetPassword(token, keys.loginSecret);
  try {
    await logInWith(email, keys);
  } catch (error) {
    // The link may have been used by this very form, when only the answer didn't arrive. Then logging in worked.
    if (!isSet && reasonOf(error) === "credentials") fail("link");
    throw error;
  }
}

const fail = (reason: api.Reason): never => {
  throw new ShareError(reason);
};

/** The answer to what should happen to goals that were on this device before the login. */
export const decideOnRest = (isShared: boolean) =>
  update((state) => withGoals(state, shareEach(state.goals, (goal) => goal.isShared ?? isShared)));

export const setSharesNew = (value: boolean) =>
  update((state, at) => (state.share ? { ...state, share: { ...state.share, sharesNew: { value, at } } } : state));

export const setAllShared = (isShared: boolean) =>
  update((state) => withAllShared(state, isShared));

/** Leaves the plans on this device. */
export async function logOut() {
  if (!getState()?.share?.needsLogin) await api.signOut();
  await update(withoutShare);
}

/** Takes the plans off this device, once it is certain that the password brings them back. */
export async function logOutAndErase(password: string) {
  await provePassword(password);
  await api.signOut();
  await update((state) => ({ ...EMPTY, clock: state.clock }));
}

/** Deletes everything the server has. The plans stay on the devices they are on. */
export async function deleteAccount() {
  await api.deleteUser();
  await update(withoutShare);
}

/* ---- Accounts from when the plans were kept on the server ---- */

/** Brings the plans to this device. False when nobody is logged in to an old account. */
export async function moveOldPlans(): Promise<boolean> {
  const found = await api.fetchOldPlans();
  if (!found) return false;
  const { userId, email, goals } = found;
  await update((state) => ({ ...bringIn(state, goals), oldCopy: { userId, email, count: goals.length } }));
  return true;
}

export async function moveFromOldAccount(email: string, password: string) {
  await api.signInToOldAccount(email.trim(), password);
  if (!(await moveOldPlans())) fail("credentials");
}

/** Deletes the old account with the plans in it, which are on this device by now. */
export async function deleteOldAccount() {
  await load();
  const oldCopy = getState()?.oldCopy;
  if (!oldCopy) return;
  await api.deleteOldPlans(oldCopy.userId);
  await update((state) => ({ ...state, oldCopy: null }));
}

/** An old account can't share. A new one takes its place, and may use the same email. */
async function dropOldAccount() {
  try {
    await deleteOldAccount();
  } catch (error) {
    // This device is no longer logged in to it. That's no reason to stop here, but the note about it stays.
    if (reasonOf(error) !== "login") throw error;
  }
}
