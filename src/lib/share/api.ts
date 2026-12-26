/** Every request the app makes to its server on behalf of an account. A device without one makes none of these. */
import type { StoredGoal } from "../device/goals";

/** What went wrong, in a form the screens have words for. */
export type Reason =
  | "offline"
  /** Not logged in, or no longer. */
  | "login"
  | "credentials"
  | "emailTaken"
  | "tooMany"
  /** The copy was made by a newer version of the app, or with another key. */
  | "unreadable"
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

type AuthAnswer = { code?: string; user?: { id: string } };

async function auth(path: string, details: object): Promise<AuthAnswer> {
  const { ok, status, body } = await call<AuthAnswer>(`/api/auth/${path}`, "POST", { body: details });
  if (ok && body) return body;
  if (body?.code?.startsWith("USER_ALREADY_EXISTS")) throw new ShareError("emailTaken");
  if (body?.code === "INVALID_EMAIL_OR_PASSWORD") throw new ShareError("credentials");
  return refuse(status);
}

/** Both give back the id of the account. `password` is the login secret, never what the person typed. */
export async function signUp(email: string, password: string): Promise<string> {
  const { user } = await auth("sign-up/email", { name: "", email, password });
  return user?.id ?? refuse(500);
}
export async function signIn(email: string, password: string): Promise<string> {
  const { user } = await auth("sign-in/email", { email, password });
  return user?.id ?? refuse(500);
}
export const signOut = () => auth("sign-out", {});
export const deleteUser = () => auth("delete-user", {});

/* ---- The shared copy ---- */

/** The account this device means. The server refuses when someone else is logged in by now. */
const forUser = (userId: string) => ({ "Plan-User": userId });

export type FoundCopy = { version: number; protectedKey?: string; data?: string };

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
