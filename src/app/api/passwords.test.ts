import { eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db";
import { account, lockedCopies, rateLimit, session, user, vaults, verification } from "@/lib/db/schema";
import { createTestDb, START_MS } from "@/lib/db/testing";
import { digestOf } from "@/lib/password";
import { POST as auth } from "./auth/[...all]/route";
import { DELETE as dropLocked, GET as getLocked } from "./locked/route";
import { PUT as putPassword } from "./password/route";
import { DELETE as dropLink, PATCH as recoverWith, POST as findLink, PUT as keepLink } from "./recovery/route";
import { POST as askForMail, PUT as resetWith } from "./reset/route";
import { GET as getCopy } from "./share/route";
import { as, type Device, open, read, secretOf, send, write } from "./testing";

let db: Db;
vi.mock("@/lib/db", () => ({ getDb: async () => db }));

const mails: { address: string; link: string; locale: string }[] = [];
let mailFails = false;
vi.mock("@/lib/mail", () => ({
  canSendMail: () => process.env.MAIL_USER !== undefined,
  sendResetLink: async (address: string, link: string, locale: string) => {
    if (mailFails) throw new Error("The mail server didn't take the mail: EAUTH 535");
    mails.push({ address, link, locale });
  },
}));

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = "only for the tests, 32 characters or more";
  db = await createTestDb();
}, START_MS);
beforeEach(async () => {
  for (const table of [user, verification, rateLimit]) await db.delete(table);
  mails.length = 0;
  mailFails = false;
  vi.stubEnv("MAIL_USER", "sender@example.com");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const EMAIL = "ann@example.com";
const POINT = `${"x".repeat(43)}.${"y".repeat(43)}`;
/** What a device makes for the link. `key` tells them apart. */
const recoveryWith = (key: string, point = POINT) => ({ point, proof: "cHJvb2Y=", key: `${point}:${key}` });

/** Headers from the version before, which didn't say which one it was. */
const asOlder = ({ cookie, userId }: Device) => ({ Cookie: cookie, "Plan-User": userId });

const change = (device: Device, more: object) =>
  send(
    putPassword,
    "PUT",
    "/api/password",
    { base: 1, protectedKey: "bmV3", data: "bmV3ZGF0YQ==", recovery: null, loginSecret: null, setsAside: false, ...more },
    as(device),
  );
const logIn = (letter: string) => send(auth, "POST", "/api/auth/sign-in/email", { email: EMAIL, password: secretOf(letter) });
const keep = (device: Device, letter: string, seen = "a2V5", recovery = recoveryWith("Zm9ybGluaw==")) =>
  send(keepLink, "PUT", "/api/recovery", { seen, hash: digestOf(secretOf(letter)), recovery }, as(device));
const find = (letter: string) => send(findLink, "POST", "/api/recovery", { secret: secretOf(letter) });
const recover = (letter: string, more: object) =>
  send(recoverWith, "PATCH", "/api/recovery", { secret: secretOf(letter), seen: "a2V5", protectedKey: "YWdhaW4=", ...more });
const locked = async (device: Device) =>
  (await send(getLocked, "GET", "/api/locked", undefined, as(device))).body.copies as { id: string }[];

describe("a new password from a device that is logged in", () => {
  it("changes the login and the copy together, and logs out every other device", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    const laptop = await open("sign-in", EMAIL, secretOf("a"));
    const bob = await open("sign-up", "bob@example.com", secretOf("a"));
    await write(phone, 0, "b25l");

    expect(await change(phone, { loginSecret: secretOf("b") })).toMatchObject({ status: 200, body: { version: 2 } });

    expect((await read(phone)).body).toEqual({ version: 2, protectedKey: "bmV3", data: "bmV3ZGF0YQ==" });
    expect((await read(laptop)).status).toBe(401);
    expect((await logIn("a")).status).toBe(401);
    expect((await logIn("b")).status).toBe(200);
    // Nobody else notices.
    expect((await read(bob)).body).toEqual({ version: 0 });
    expect((await open("sign-in", "bob@example.com", secretOf("a"))).userId).toBe(bob.userId);
  });

  it("changes nothing when another device was faster", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    const laptop = await open("sign-in", EMAIL, secretOf("a"));
    await write(phone, 0, "b25l");
    await write(phone, 1, "dHdv");

    expect((await change(phone, { loginSecret: secretOf("b") })).status).toBe(409);
    expect((await read(laptop)).body).toEqual({ version: 2, protectedKey: "a2V5", data: "dHdv" });
    expect((await logIn("a")).status).toBe(200);
    expect((await logIn("b")).status).toBe(401);
  });

  it("changes nothing when any part of it fails", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    await write(phone, 0, "b25l");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await db.execute(sql`alter table "verification" rename to "away"`);
    try {
      expect((await change(phone, { loginSecret: secretOf("b") })).status).toBe(500);
    } finally {
      await db.execute(sql`alter table "away" rename to "verification"`);
    }
    expect((await read(phone)).body).toEqual({ version: 1, protectedKey: "a2V5", data: "b25l" });
    expect((await logIn("a")).status).toBe(200);
  });

  it("works before anything was shared", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    expect((await change(phone, { base: 0, loginSecret: secretOf("b") })).body).toEqual({ version: 1 });
    expect((await read(phone)).body).toMatchObject({ version: 1, protectedKey: "bmV3" });
    expect((await logIn("b")).status).toBe(200);
  });

  it("is only for the person's own devices", async () => {
    const ann = await open("sign-up", EMAIL, secretOf("a"));
    const bob = await open("sign-up", "bob@example.com", secretOf("b"));
    await write(ann, 0, "b25l");
    for (const stranger of [{ ...bob, userId: ann.userId }, { ...ann, cookie: "" }]) {
      expect((await change(stranger, { loginSecret: secretOf("c") })).status).toBe(401);
    }
    expect((await change(ann, { loginSecret: "my password" })).status).toBe(400);
    expect((await logIn("a")).status).toBe(200);
  });
});

describe("the recovery link", () => {
  it("lets the person choose a new password for the same copy", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    await write(phone, 0, "b25l");
    expect((await find("l")).status).toBe(404);
    expect((await keep(phone, "l")).status).toBe(200);
    expect((await read(phone, 1)).body).toEqual({ version: 1, recovery: recoveryWith("Zm9ybGluaw==") });

    const found = await find("l");
    expect(found.body).toEqual({
      ...{ userId: phone.userId, email: EMAIL, protectedKey: "a2V5" },
      recovery: recoveryWith("Zm9ybGluaw=="),
    });
    expect((await recover("l", { loginSecret: secretOf("b") })).status).toBe(200);

    expect((await read(phone)).status).toBe(401);
    expect((await logIn("a")).status).toBe(401);
    const laptop = await open("sign-in", EMAIL, secretOf("b"));
    expect((await read(laptop)).body).toMatchObject({ version: 1, protectedKey: "YWdhaW4=", data: "b25l" });
    // It can be used again: the person may have closed the page too early.
    expect((await recover("l", { seen: "YWdhaW4=", loginSecret: secretOf("c") })).status).toBe(200);
    expect((await logIn("c")).status).toBe(200);
  });

  it("is kept by the server only as a digest", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    await write(phone, 0, "b25l");
    await keep(phone, "l");
    expect(JSON.stringify(await db.select().from(vaults))).not.toContain(secretOf("l"));
  });

  it("stays the same through a change of password", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    await write(phone, 0, "b25l");
    await keep(phone, "l");
    const recovery = recoveryWith("bmV4dA==");
    expect((await change(phone, { recovery, loginSecret: secretOf("b") })).status).toBe(200);
    expect((await find("l")).body).toMatchObject({ protectedKey: "bmV3", recovery });
  });

  it("isn't lost when another device makes it while the password changes", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    await write(phone, 0, "b25l");
    await keep(phone, "l");
    // This device doesn't know yet that there is a link, or knows another one.
    expect((await change(phone, { loginSecret: secretOf("b") })).status).toBe(409);
    const other = recoveryWith("bmV4dA==", `${"o".repeat(43)}.${"y".repeat(43)}`);
    expect((await change(phone, { recovery: other, loginSecret: secretOf("b") })).status).toBe(409);
    expect((await find("l")).status).toBe(200);
  });

  it("isn't made for a key that has been replaced", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    await write(phone, 0, "b25l");
    await change(phone, { loginSecret: secretOf("b") });
    expect((await keep(phone, "l")).status).toBe(409);
    expect((await keep(phone, "l", "bmV3")).status).toBe(200);
    // Nor used for one.
    expect((await recover("l", { seen: "a2V5", loginSecret: secretOf("c") })).status).toBe(409);
    expect((await logIn("b")).status).toBe(200);
  });

  it("stops working when there is a newer one, or none", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    await write(phone, 0, "b25l");
    await keep(phone, "l");
    await keep(phone, "m");
    expect((await find("l")).status).toBe(404);
    expect((await find("m")).status).toBe(200);
    expect((await send(dropLink, "DELETE", "/api/recovery", undefined, as(phone))).status).toBe(200);
    expect((await find("m")).status).toBe(404);
    expect((await recover("m", { loginSecret: secretOf("b") })).status).toBe(409);
    expect((await read(phone, 1)).body).toEqual({ version: 1 });
  });

  it("is made and dropped only by the person", async () => {
    const ann = await open("sign-up", EMAIL, secretOf("a"));
    const bob = await open("sign-up", "bob@example.com", secretOf("b"));
    await write(ann, 0, "b25l");
    await keep(ann, "l");
    const stranger = { ...bob, userId: ann.userId };
    expect((await keep(stranger, "m")).status).toBe(401);
    expect((await send(dropLink, "DELETE", "/api/recovery", undefined, as(stranger))).status).toBe(401);
    expect((await find("l")).status).toBe(200);
  });
});

describe("a new password by mail", () => {
  const ask = (email: string, ip = "203.0.113.7") =>
    send(askForMail, "POST", "/api/reset", { email, locale: "ko" }, { "X-Real-Ip": ip });
  const use = (token: string, letter: string) =>
    send(resetWith, "PUT", "/api/reset", { token, loginSecret: secretOf(letter) });
  /** Takes the link apart the way the page does. */
  const linkOf = (index: number) => {
    const [address, hash = ""] = mails[index]!.link.split("#");
    const [token = "", email = ""] = hash.split(".");
    return { address, token, email: Buffer.from(email, "base64url").toString() };
  };

  it("works once, and ends every login", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    await write(phone, 0, "b25l");
    expect(await ask("Ann@Example.com")).toMatchObject({ status: 200, body: {} });
    expect(mails).toMatchObject([{ address: EMAIL, locale: "ko" }]);
    const { address, token, email } = linkOf(0);
    expect(address).toBe("http://localhost:3000/reset");
    expect(email).toBe(EMAIL);

    expect((await use(token, "b")).status).toBe(200);
    expect((await read(phone)).status).toBe(401);
    expect((await logIn("a")).status).toBe(401);
    expect((await logIn("b")).status).toBe(200);
    // The copy is still there, locked with the earlier password.
    expect(await db.select().from(vaults)).toMatchObject([{ version: 1, protectedKey: "a2V5", data: "b25l" }]);

    expect((await use(token, "c")).status).toBe(410);
    expect((await logIn("b")).status).toBe(200);
  });

  it("doesn't tell who has an account", async () => {
    expect(await ask("nobody@example.com")).toMatchObject({ status: 200, body: {} });
    expect(mails).toEqual([]);
    expect(await db.select().from(verification)).toEqual([]);
  });

  it("runs out after an hour, and when another link was used", async () => {
    await open("sign-up", EMAIL, secretOf("a"));
    await ask(EMAIL);
    await ask(EMAIL);
    const [first, second] = [linkOf(0), linkOf(1)];
    expect((await use(first.token, "b")).status).toBe(200);
    expect((await use(second.token, "c")).status).toBe(410);

    await ask(EMAIL);
    await db.update(verification).set({ expiresAt: new Date(Date.now() - 1) });
    expect((await use(linkOf(2).token, "c")).status).toBe(410);
    expect((await use("made up", "c")).status).toBe(410);
    expect((await logIn("b")).status).toBe(200);
  });

  it("can't be had from what is in the database", async () => {
    await open("sign-up", EMAIL, secretOf("a"));
    await ask(EMAIL);
    const [row] = await db.select().from(verification);
    expect(row!.identifier).not.toContain(linkOf(0).token);
    expect((await use(row!.identifier.replace("reset/", ""), "b")).status).toBe(410);
  });

  it("is sent only a few times an hour to one person, and to one sender", async () => {
    await open("sign-up", EMAIL, secretOf("a"));
    const answers = [];
    for (let i = 0; i < 4; i++) answers.push((await ask(EMAIL, `203.0.113.${i}`)).status);
    expect(answers).toEqual([200, 200, 200, 429]);
    expect(mails).toHaveLength(3);
    for (let i = 0; i < 10; i++) expect((await ask(`${i}@example.com`, "198.51.100.1")).status).toBe(200);
    expect((await ask("10@example.com", "198.51.100.1")).status).toBe(429);
  });

  it("says so when the mail can't be sent, without naming anyone in the log", async () => {
    await open("sign-up", EMAIL, secretOf("a"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mailFails = true;
    expect(await ask(EMAIL)).toMatchObject({ status: 503, body: { code: "MAIL_FAILED" } });
    vi.stubEnv("MAIL_USER", undefined);
    expect(await ask(EMAIL)).toMatchObject({ status: 503, body: { code: "MAIL_FAILED" } });
    expect(log.mock.calls.flat().join("\n")).toMatch(/EAUTH[^]*MAIL_USER/);
    expect(log.mock.calls.flat().join("\n")).not.toContain(EMAIL);
  });

  it("leads to the app's own address, whatever the request says", async () => {
    await open("sign-up", EMAIL, secretOf("a"));
    const askAt = (origin: string) =>
      askForMail(new Request(`${origin}/api/reset`, { method: "POST", body: JSON.stringify({ email: EMAIL, locale: "en" }) }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await askAt("https://evil.example")).status).toBe(500);
    expect(mails).toEqual([]);
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "plan.example.com");
    await askAt("https://evil.example");
    vi.stubEnv("BETTER_AUTH_URL", "https://my.example.org/");
    await askAt("https://evil.example");
    expect(mails.map(({ link }) => link.split("#")[0])).toEqual(["https://plan.example.com/reset", "https://my.example.org/reset"]);
  });

  it("does nothing for an account that is gone", async () => {
    const ann = await open("sign-up", EMAIL, secretOf("a"));
    await ask(EMAIL);
    await db.delete(user).where(eq(user.id, ann.userId));
    expect((await use(linkOf(0).token, "b")).status).toBe(410);
    expect(await db.select().from(account)).toEqual([]);
  });

  it("leaves nothing behind when the account is deleted", async () => {
    const ann = await open("sign-up", EMAIL, secretOf("a"));
    await ask(EMAIL);
    expect(await db.$count(verification)).toBe(1);
    expect((await send(auth, "POST", "/api/auth/delete-user", {}, as(ann))).status).toBe(200);
    expect(await db.$count(verification)).toBe(0);
  });
});

describe("a copy that the new password doesn't open", () => {
  async function lockOut() {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    await write(phone, 0, "b25l");
    await keep(phone, "l");
    expect((await change(phone, { setsAside: true })).body).toEqual({ version: 2 });
    return phone;
  }

  it("is set aside with everything that opens it, and a new one takes its place", async () => {
    const phone = await lockOut();
    expect((await read(phone)).body).toEqual({
      ...{ version: 2, protectedKey: "bmV3", data: "bmV3ZGF0YQ==" },
      ...{ locked: 1, firstVersion: 2 },
    });
    const [copy] = await locked(phone);
    expect(copy).toEqual({ id: expect.any(String), version: 1, protectedKey: "a2V5", recovery: recoveryWith("Zm9ybGluaw==") });
    const contents = await send(getLocked, "GET", `/api/locked?id=${copy!.id}`, undefined, as(phone));
    expect(contents.body).toEqual({ data: "b25l" });
    // The link finds it, but it takes a login to open it: the new password is worth more.
    expect((await find("l")).body).toEqual({ userId: phone.userId, email: EMAIL, isLocked: true });
    expect((await recover("l", { loginSecret: secretOf("c") })).status).toBe(409);
  });

  it("goes when the person says so, and with the account", async () => {
    const phone = await lockOut();
    const [copy] = await locked(phone);
    expect((await send(dropLocked, "DELETE", `/api/locked?id=${copy!.id}`, undefined, as(phone))).status).toBe(200);
    expect(await locked(phone)).toEqual([]);
    expect((await read(phone, 2)).body).toEqual({ version: 2, firstVersion: 2 });
    expect((await find("l")).status).toBe(404);

    await change(phone, { base: 2, setsAside: true });
    expect(await locked(phone)).toHaveLength(1);
    await send(auth, "POST", "/api/auth/delete-user", {}, as(phone));
    expect(await db.select().from(lockedCopies)).toEqual([]);
  });

  it("is nobody else's business", async () => {
    const phone = await lockOut();
    const bob = await open("sign-up", "bob@example.com", secretOf("b"));
    const [copy] = await locked(phone);
    expect(await locked(bob)).toEqual([]);
    const path = `/api/locked?id=${copy!.id}`;
    expect((await send(getLocked, "GET", path, undefined, as(bob))).status).toBe(404);
    await send(dropLocked, "DELETE", path, undefined, as(bob));
    expect((await send(getLocked, "GET", path, undefined, as({ ...phone, cookie: "" }))).status).toBe(401);
    expect((await send(getLocked, "GET", "/api/locked?id=1", undefined, as(phone))).status).toBe(404);
    expect(await locked(phone)).toHaveLength(1);
  });

  it("isn't mistaken for deleted goals by an app from before", async () => {
    const phone = await lockOut();
    expect((await send(getCopy, "GET", "/api/share?since=1", undefined, asOlder(phone))).status).toBe(409);
    // As long as the copy has not started over, it works as before.
    const bob = await open("sign-up", "bob@example.com", secretOf("b"));
    await write(bob, 0, "b25l");
    await change(bob, { loginSecret: secretOf("c") });
    expect((await send(getCopy, "GET", "/api/share?since=1", undefined, asOlder(bob))).body).toMatchObject({ version: 2 });
  });

  it("isn't set aside when another device changed it meanwhile", async () => {
    const phone = await open("sign-up", EMAIL, secretOf("a"));
    await write(phone, 0, "b25l");
    await write(phone, 1, "dHdv");
    expect((await change(phone, { setsAside: true })).status).toBe(409);
    expect(await locked(phone)).toEqual([]);
    expect(await db.select().from(session)).toHaveLength(1);
  });
});
