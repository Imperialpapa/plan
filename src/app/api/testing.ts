import { expect } from "vitest";
import { POST as auth } from "./auth/[...all]/route";
import { GET as getCopy, PUT as putCopy } from "./share/route";

/* For tests: a device that talks to the routes. */

const ORIGIN = "http://localhost:3000";
/** Looks like something made from a password. */
export const secretOf = (letter: string) => `${letter.repeat(43)}=`;

export type Device = { cookie: string; userId: string };
export type Handler = (request: Request) => Promise<Response>;

export async function send(handler: Handler, method: string, path: string, body?: object, headers: Record<string, string> = {}) {
  const response = await handler(
    new Request(ORIGIN + path, {
      method,
      body: body && JSON.stringify(body),
      headers: {
        Origin: ORIGIN,
        "Content-Type": "application/json",
        "User-Agent": "Test browser",
        "X-Forwarded-For": "203.0.113.7",
        ...headers,
      },
    }),
  );
  return { status: response.status, body: await response.json().catch(() => null), response };
}

export async function open(path: "sign-up" | "sign-in", email: string, password: string): Promise<Device> {
  const { status, body, response } = await send(auth, "POST", `/api/auth/${path}/email`, { name: "Ann", email, password });
  expect(status).toBe(200);
  return { cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "", userId: body.user.id };
}

export const as = ({ cookie, userId }: Device) => ({ Cookie: cookie, "Plan-User": userId, "Plan-App": "2" });
export const read = (device: Device, since = 0) => send(getCopy, "GET", `/api/share?since=${since}`, undefined, as(device));
export const write = (device: Device, base: number, data: string) =>
  send(putCopy, "PUT", "/api/share", { base, protectedKey: "a2V5", data }, as(device));
