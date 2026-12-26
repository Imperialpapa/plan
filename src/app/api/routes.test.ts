import { hashPassword } from "better-auth/crypto";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db";
import { account, checkins, goals, session, user, vaults } from "@/lib/db/schema";
import { createTestDb, START_MS } from "@/lib/db/testing";
import { POST as auth } from "./auth/[...all]/route";
import { DELETE as deleteOldPlans, GET as getOldPlans } from "./old-plans/route";
import { GET as getCopy, PUT as putCopy } from "./share/route";

let db: Db;
vi.mock("@/lib/db", () => ({ getDb: async () => db }));

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = "only for the tests, 32 characters or more";
  db = await createTestDb();
}, START_MS);
beforeEach(async () => {
  await db.delete(user);
});
afterEach(() => {
  vi.restoreAllMocks();
});

/* ---- A device ---- */

const ORIGIN = "http://localhost:3000";
const secretOf = (letter: string) => `${letter.repeat(43)}=`;

type Device = { cookie: string; userId: string };
type Handler = (request: Request) => Promise<Response>;

async function send(handler: Handler, method: string, path: string, body?: object, headers: Record<string, string> = {}) {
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

async function open(path: "sign-up" | "sign-in", email: string, password: string): Promise<Device> {
  const { status, body, response } = await send(auth, "POST", `/api/auth/${path}/email`, { name: "Ann", email, password });
  expect(status).toBe(200);
  return { cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "", userId: body.user.id };
}

const as = ({ cookie, userId }: Device) => ({ Cookie: cookie, "Plan-User": userId });
const read = (device: Device, since = 0) => send(getCopy, "GET", `/api/share?since=${since}`, undefined, as(device));
const write = (device: Device, base: number, data: string) =>
  send(putCopy, "PUT", "/api/share", { base, protectedKey: "a2V5", data }, as(device));

/* ---- What it has to hold to ---- */

describe("accounts", () => {
  it("keep nothing about the person but the email", async () => {
    await open("sign-up", "Ann@Example.com", secretOf("a"));

    const [row] = await db.select().from(user);
    expect(row).toMatchObject({ email: "ann@example.com", name: "", image: null });
    expect(await db.select().from(session)).toMatchObject([{ ipAddress: null, userAgent: null }]);
    const [login] = await db.select().from(account);
    expect(login?.password).toBeTruthy();
    expect(login?.password).not.toContain(secretOf("a"));
  });

  it("are not opened by a page that would send the password itself", async () => {
    const body = { name: "Ann", email: "ann@example.com", password: "correct horse battery" };
    const answer = await send(auth, "POST", "/api/auth/sign-up/email", body);
    expect(answer).toMatchObject({ status: 400, body: { code: "OUTDATED_PAGE" } });
    expect(await db.select().from(user)).toEqual([]);
  });

  it("answer wrong details the same way, whether or not the email has an account", async () => {
    await open("sign-up", "ann@example.com", secretOf("a"));
    for (const email of ["ann@example.com", "bob@example.com"]) {
      const answer = await send(auth, "POST", "/api/auth/sign-in/email", { email, password: secretOf("b") });
      expect(answer).toMatchObject({ status: 401, body: { code: "INVALID_EMAIL_OR_PASSWORD" } });
    }
  });

  it("forget logins that ran out", async () => {
    const { userId } = await open("sign-up", "ann@example.com", secretOf("a"));
    await db.update(session).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(session.userId, userId));
    await open("sign-in", "ann@example.com", secretOf("a"));
    expect(await db.select().from(session)).toHaveLength(1);
  });

  it("take everything with them when they are deleted, without asking for the password", async () => {
    const ann = await open("sign-up", "ann@example.com", secretOf("a"));
    const bob = await open("sign-up", "bob@example.com", secretOf("b"));
    await write(ann, 0, "QW5u");
    await write(bob, 0, "Qm9i");

    expect((await send(auth, "POST", "/api/auth/delete-user", {}, as(ann))).status).toBe(200);

    expect(await db.select({ id: user.id }).from(user)).toEqual([{ id: bob.userId }]);
    for (const table of [session, account, vaults]) {
      expect(await db.select({ userId: table.userId }).from(table)).toEqual([{ userId: bob.userId }]);
    }
    expect((await read(ann)).status).toBe(401);
  });

  it("stay out of the log when the database fails", async () => {
    const written: string[] = [];
    for (const kind of ["error", "warn", "log", "info"] as const) {
      vi.spyOn(console, kind).mockImplementation((...args) => {
        written.push(args.map((arg) => (arg instanceof Error ? `${arg.stack} ${String(arg.cause)}` : String(arg))).join(" "));
      });
    }
    await db.execute(sql`alter table "user" rename to "away"`);
    try {
      for (const path of ["sign-up", "sign-in"]) {
        const body = { name: "", email: "ann@example.com", password: secretOf("a") };
        expect((await send(auth, "POST", `/api/auth/${path}/email`, body)).status).toBeGreaterThanOrEqual(400);
      }
    } finally {
      await db.execute(sql`alter table "away" rename to "user"`);
    }
    expect(written.join("\n")).toContain("does not exist");
    expect(written.join("\n")).not.toContain("ann@example.com");
    expect(written.join("\n")).not.toContain(secretOf("a"));
  });
});

describe("the shared copy", () => {
  it("is only for the person it belongs to", async () => {
    const ann = await open("sign-up", "ann@example.com", secretOf("a"));
    const bob = await open("sign-up", "bob@example.com", secretOf("b"));
    await write(ann, 0, "QW5u");

    expect((await read(bob)).body).toEqual({ version: 0 });
    // Bob's login on a device that still means Ann's account, and the other way round.
    for (const mixed of [{ ...bob, userId: ann.userId }, { ...ann, userId: bob.userId }, { ...ann, cookie: "" }]) {
      expect((await read(mixed)).status).toBe(401);
      expect((await write(mixed, 1, "WFhY")).status).toBe(401);
    }
    expect((await read(ann)).body).toEqual({ version: 1, protectedKey: "a2V5", data: "QW5u" });
  });

  it("is sent only to devices that don't have it yet", async () => {
    const phone = await open("sign-up", "ann@example.com", secretOf("a"));
    const laptop = await open("sign-in", "ann@example.com", secretOf("a"));
    expect((await write(phone, 0, "b25l")).body).toEqual({ version: 1 });

    expect((await read(laptop)).body).toMatchObject({ version: 1, data: "b25l" });
    expect((await read(laptop, 1)).body).toEqual({ version: 1 });
  });

  it("is never overwritten by a device that missed a change", async () => {
    const phone = await open("sign-up", "ann@example.com", secretOf("a"));
    const laptop = await open("sign-in", "ann@example.com", secretOf("a"));
    await write(phone, 0, "b25l");

    expect((await write(laptop, 0, "bGF0ZQ==")).status).toBe(409);
    const both = await Promise.all([write(phone, 1, "cGhvbmU="), write(laptop, 1, "bGFwdG9w")]);
    expect(both.map((answer) => answer.status).sort()).toEqual([200, 409]);
    const winner = both[0]?.status === 200 ? "cGhvbmU=" : "bGFwdG9w";
    expect((await read(phone)).body).toMatchObject({ version: 2, data: winner });
  });

  it("has to be encrypted and of a reasonable size", async () => {
    const ann = await open("sign-up", "ann@example.com", secretOf("a"));
    expect((await write(ann, 0, '{"goals":[]}')).status).toBe(400);
    expect((await write(ann, 0, "A".repeat(1_500_001))).status).toBe(400);
    expect((await send(putCopy, "PUT", "/api/share", undefined, as(ann))).status).toBe(400);
    expect((await read(ann)).body).toEqual({ version: 0 });
  });
});

describe("accounts from when the plans were kept on the server", () => {
  const YEAR = "0d6f4f0e-6f3a-4c39-9d0b-1f2f6f0f0001";
  const DAY = "0d6f4f0e-6f3a-4c39-9d0b-1f2f6f0f0002";

  async function openOldAccount(): Promise<Device> {
    await db.insert(user).values({ id: "ann", name: "Ann", email: "ann@example.com" });
    const password = await hashPassword("old password");
    await db.insert(account).values({ id: "a1", accountId: "ann", providerId: "credential", userId: "ann", password });
    await db.insert(goals).values([
      { id: YEAR, userId: "ann", kind: "year", title: "Read", startDate: "2026-01-01", endDate: "2026-12-31" },
      {
        ...{ id: DAY, userId: "ann", kind: "day", title: "Pages", parentId: YEAR, metric: "count", target: 20.5 },
        ...{ startDate: "2026-06-01", endDate: "2026-06-30", repeatDays: 127, unit: "p" },
      },
    ]);
    await db.insert(checkins).values({ goalId: DAY, userId: "ann", date: "2026-06-02", amount: 12.5 });
    return open("sign-in", "ann@example.com", "old password");
  }

  it("hand their plans over in the form a device keeps them in", async () => {
    const ann = await openOldAccount();
    const { status, body } = await send(getOldPlans, "GET", "/api/old-plans", undefined, as(ann));

    expect(status).toBe(200);
    expect(body).toMatchObject({ userId: "ann", email: "ann@example.com" });
    expect(body.goals).toHaveLength(2);
    expect(body.goals.find((goal: { id: string }) => goal.id === DAY)).toEqual({
      ...{ id: DAY, kind: "day", title: "Pages", note: "", parentId: YEAR, metric: "count", target: 20.5, unit: "p" },
      ...{ startDate: "2026-06-01", endDate: "2026-06-30", repeatDays: 127, closedOn: null, isShared: null },
      createdAt: expect.any(Number),
      changedAt: expect.any(Number),
      logs: { "2026-06-02": { amount: 12.5, at: expect.any(Number) } },
    });
    // Handing them over deletes nothing.
    expect(await db.select().from(goals)).toHaveLength(2);
  });

  it("are deleted together with their plans once the person says so", async () => {
    const ann = await openOldAccount();
    expect((await send(deleteOldPlans, "DELETE", "/api/old-plans", undefined, as(ann))).status).toBe(200);
    for (const table of [user, session, account, goals, checkins]) expect(await db.select().from(table)).toEqual([]);
  });

  it("tell a device that isn't logged in whether another one has deleted them already", async () => {
    const ann = await openOldAccount();
    const remove = (headers: Record<string, string>) => send(deleteOldPlans, "DELETE", "/api/old-plans", undefined, headers);
    expect((await remove({ "Plan-User": ann.userId })).status).toBe(401);
    expect(await db.select().from(goals)).toHaveLength(2);
    expect((await remove(as(ann))).status).toBe(200);
    expect((await remove(as(ann))).status).toBe(404);
  });

  it("are the only ones this works for", async () => {
    const bob = await open("sign-up", "bob@example.com", secretOf("b"));
    expect((await send(getOldPlans, "GET", "/api/old-plans", undefined, as(bob))).status).toBe(404);
    expect((await send(deleteOldPlans, "DELETE", "/api/old-plans", undefined, as(bob))).status).toBe(401);
    expect(await db.select().from(user)).toHaveLength(1);
  });
});
