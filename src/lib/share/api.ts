/** Every request the app makes to its server on behalf of an account. A device without one makes none of these. */
import type { StoredGoal } from "../device/goals";
import type { Locale } from "../i18n/config";
import type { Recovery } from "./crypto";

/** What went wrong, in a form the screens have words for. */
export type Reason =
  | "offline"
  /** Not logged in, or no longer. */
  | "login"
  | "credentials"
  /** The password alone, where the email is known. */
  | "password"
  | "emailTaken"
  | "tooMany"
  /** The copy was made by a newer version of the app, or with another key. */
  | "unreadable"
  /** The link from the mail ran out or was used before. */
  | "link"
  /** The server couldn't send the mail. */
  | "mail"
  | "failed";

export class ShareError extends Error {
  constructor(readonly reason: Reason) {
    super(reason);
    this.name = "ShareError";
  }
}

const TIMEOUT_MS = 30_000;

export const reasonOf = (error: unknown): Reason => (error instanceof ShareError ? error.reason : "failed");

type Call = { body?: object; headers?: Record<string, string>; isLeaving?: boolean };
/** `body` is null when the answer isn't from this app, but for example from the login page of a hotel's Wi-Fi. */
type Answer<T> = { ok: boolean; status: number; body: T | null };

async function call<T>(path: string, method: string, { body, headers, isLeaving }: Call = {}): Promise<Answer<T>> {
  const text = body && JSON.stringify(body);
  try {
    const response = await fetch(path, {
      method,
      body: text,
      headers: { ...headers, ...(text ? { "Content-Type": "application/json" } : {}) },
      cache: "no-store",
      // Lets the request finish while the app is being closed. Browsers only allow that for small ones.
      keepalive: isLeaving && (text?.length ?? 0) < 60_000,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // Always read to the end. Until then the browser keeps the connection open.
    return { ok: response.ok, status: response.status, body: parse<T>(await response.text()) };
  } catch {
    throw new ShareError("offline");
  }
}

function parse<T>(text: string): T | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const refuse = (status: number): never => {
  throw new ShareError(status === 401 ? "login" : status === 429 ? "tooMany" : "failed");
};

/* ---- Accounts ---- */

type AuthAnswer = { code?: string; user?: { id: string; name: string } };

async function auth(path: string, details: object): Promise<AuthAnswer> {
  const { ok, status, body } = await call<AuthAnswer>(`/api/auth/${path}`, "POST", { body: details });
  if (ok && body) return body;
  if (body?.code?.startsWith("USER_ALREADY_EXISTS")) throw new ShareError("emailTaken");
  if (body?.code === "INVALID_EMAIL_OR_PASSWORD") throw new ShareError("credentials");
  return refuse(status);
}

/** Gives back the id of the account. `password` is the login secret, never what the person typed. */
export async function signUp(email: string, password: string): Promise<string> {
  const { user } = await auth("sign-up/email", { name: "", email, password });
  return user?.id ?? refuse(500);
}
/** The same. Accounts from when the plans were kept on the server have a name. */
export async function signIn(email: string, password: string): Promise<{ userId: string; isOld: boolean }> {
  const { user } = await auth("sign-in/email", { email, password });
  return user ? { userId: user.id, isOld: user.name !== "" } : refuse(500);
}
export const signOut = () => auth("sign-out", {});
export const deleteUser = () => auth("delete-user", {});

/* ---- The shared copy ---- */

/**
 * The account this device means. The server refuses when someone else is logged
 * in by now. `Plan-App` tells it that this version knows that a copy can start over.
 */
const forUser = (userId: string) => ({ "Plan-User": userId, "Plan-App": "2" });

/** What opens a copy, one way or the other. */
type Keys = { protectedKey: string; recovery?: Recovery | null };

export type FoundCopy = Partial<Keys> & {
  version: number;
  data?: string;
  recovery?: Recovery;
  /** How many copies wait for an earlier password. */
  locked?: number;
  /** The version it started over with, after a copy that nobody could open. */
  firstVersion?: number;
};

/** `version` 0 means there is no copy yet. Without `data`, nothing changed since the version asked about. */
export async function fetchCopy(userId: string, since: number): Promise<FoundCopy> {
  const { ok, status, body } = await call<FoundCopy>(`/api/share?since=${since}`, "GET", { headers: forUser(userId) });
  return ok && body ? body : refuse(status);
}

type NewCopy = { base: number; protectedKey: string; data: string };

/** The number of the new version, or null when another device changed the copy first. */
export async function sendCopy(userId: string, copy: NewCopy, isLeaving: boolean): Promise<number | null> {
  const { ok, status, body } = await call<{ version: number }>("/api/share", "PUT", {
    body: copy,
    headers: forUser(userId),
    isLeaving,
  });
  if (status === 409) return null;
  return ok && body ? body.version : refuse(status);
}

type RenewedCopy = NewCopy & {
  recovery: Recovery | null;
  /** Changes the login in the same step. Null when it has changed already. */
  loginSecret: string | null;
  /** Keeps the copy there is for the earlier password. */
  setsAside: boolean;
};

/** The same for a copy under a new key. */
export async function replaceCopy(userId: string, copy: RenewedCopy): Promise<number | null> {
  const { ok, status, body } = await call<{ version: number }>("/api/password", "PUT", {
    body: copy,
    headers: forUser(userId),
  });
  if (status === 409) return null;
  return ok && body ? body.version : refuse(status);
}

/* ---- Copies that wait for an earlier password ---- */

export type LockedCopy = Keys & { id: string; version: number };

export async function listLocked(userId: string): Promise<LockedCopy[]> {
  const { ok, status, body } = await call<{ copies: LockedCopy[] }>("/api/locked", "GET", { headers: forUser(userId) });
  return ok && body ? body.copies : refuse(status);
}

export async function fetchLocked(userId: string, id: string): Promise<string> {
  const { ok, status, body } = await call<{ data: string }>(`/api/locked?id=${id}`, "GET", { headers: forUser(userId) });
  return ok && body ? body.data : refuse(status);
}

export async function deleteLocked(userId: string, id: string): Promise<void> {
  const { ok, status } = await call(`/api/locked?id=${id}`, "DELETE", { headers: forUser(userId) });
  if (!ok) refuse(status);
}

/* ---- The recovery link. `secret` proves that someone has it, `seen` is the protected key this device worked from. ---- */

/** False when the password has changed since. */
export async function keepRecovery(userId: string, link: { seen: string; hash: string; recovery: Recovery }) {
  const { ok, status } = await call("/api/recovery", "PUT", { body: link, headers: forUser(userId) });
  return ok || (status === 409 ? false : refuse(status));
}

export async function dropRecovery(userId: string): Promise<void> {
  const { ok, status } = await call("/api/recovery", "DELETE", { headers: forUser(userId) });
  if (!ok) refuse(status);
}

export type FoundByLink = { userId: string; email: string } & (
  | { protectedKey: string; recovery: Recovery; isLocked?: undefined }
  | { isLocked: true }
);

/** Null when the link no longer belongs to anything. */
export async function findByLink(secret: string): Promise<FoundByLink | null> {
  const { ok, status, body } = await call<FoundByLink>("/api/recovery", "POST", { body: { secret } });
  if (status === 404) return null;
  return ok && body ? body : refuse(status);
}

type NewPassword = { secret: string; seen: string; protectedKey: string; loginSecret: string };

/** False when the device has to look again first. */
export async function recover(password: NewPassword): Promise<boolean> {
  const { ok, status } = await call("/api/recovery", "PATCH", { body: password });
  return ok || (status === 409 ? false : refuse(status));
}

/* ---- A new password by mail ---- */

export async function askForMail(email: string, locale: Locale): Promise<void> {
  const { ok, status } = await call("/api/reset", "POST", { body: { email, locale } });
  if (status === 503) throw new ShareError("mail");
  if (!ok) refuse(status);
}

/** False when the link ran out or was used before. */
export async function resetPassword(token: string, loginSecret: string): Promise<boolean> {
  const { ok, status } = await call("/api/reset", "PUT", { body: { token, loginSecret } });
  return ok || (status === 410 ? false : refuse(status));
}

/* ---- Accounts from when the plans were kept on the server ---- */

/** Logs in the way it was done back then, when the password itself was sent. */
export const signInToOldAccount = (email: string, password: string) => auth("sign-in/email", { email, password });

type OldPlans = { userId: string; email: string; goals: StoredGoal[] };

/** Null when nobody is logged in, or not to an account from that time. */
export async function fetchOldPlans(): Promise<OldPlans | null> {
  const { ok, status, body } = await call<OldPlans>("/api/old-plans", "GET");
  if (status === 401 || status === 404) return null;
  return ok && body ? body : refuse(status);
}

/** Deletes them on the server, together with the old account. Fine if another device did so before. */
export async function deleteOldPlans(userId: string): Promise<void> {
  const { ok, status } = await call("/api/old-plans", "DELETE", { headers: forUser(userId) });
  if (!ok && status !== 404) refuse(status);
}
