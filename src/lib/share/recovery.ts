/** The recovery link: made on a device, kept by the person, and used when the password is forgotten. */
import { getState } from "../device/store";
import { logInWith } from "./account";
import * as api from "./api";
import { type FoundByLink, ShareError } from "./api";
import { createRecovery, keysFromPassword, openCopyKey, protectWithPassword, secretFromLink } from "./crypto";
import { finishSharing, updateShare } from "./sync";

/** The password can change on another device meanwhile, but not this many times in a row. */
const ROUNDS = 3;

function getShare() {
  const share = getState()?.share;
  if (!share) throw new ShareError("login");
  return share;
}

/** Makes a new link. The one from before stops working. */
export async function makeRecoveryLink(password: string): Promise<string> {
  const { userId, email } = getShare();
  const { guard } = await keysFromPassword(email, password);
  // Right after signing up there may be no copy on the server yet.
  await finishSharing();
  for (let round = 0; round < ROUNDS; round++) {
    const { protectedKey = "" } = await api.fetchCopy(userId, 0);
    await openCopyKey(guard, protectedKey, userId).catch(() => {
      throw new ShareError("password");
    });
    const { code, hash, recovery } = await createRecovery(guard, protectedKey, userId);
    if (await api.keepRecovery(userId, { seen: protectedKey, hash, recovery })) {
      await updateShare(userId, (_, share) => ({ share: { ...share, hasRecovery: true } }));
      // What follows the "#" is never sent to the server, not even when the link is opened.
      return `${window.location.origin}/recover#${code}`;
    }
  }
  throw new ShareError("failed");
}

export async function dropRecoveryLink(): Promise<void> {
  const { userId } = getShare();
  await api.dropRecovery(userId);
  await updateShare(userId, (_, share) => ({ share: { ...share, hasRecovery: false } }));
}

/** What the link belongs to, or null when it no longer works. */
export const lookUpLink = async (code: string): Promise<FoundByLink | null> => api.findByLink(await secretFromLink(code));

/** Chooses a new password with the link and logs in. The copy opens with it right away. */
export async function recoverWithLink(code: string, password: string): Promise<void> {
  const secret = await secretFromLink(code);
  for (let round = 0; round < ROUNDS; round++) {
    const found = await api.findByLink(secret);
    if (!found || found.isLocked) throw new ShareError("link");
    const { userId, email, protectedKey: seen, recovery } = found;
    const keys = await keysFromPassword(email, password);
    const protectedKey = await protectWithPassword(code, recovery, keys.guard, userId);
    if (await api.recover({ secret, seen, protectedKey, loginSecret: keys.loginSecret })) return logInWith(email, keys);
  }
  throw new ShareError("failed");
}
