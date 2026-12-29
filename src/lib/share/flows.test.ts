import { hashPassword } from "better-auth/crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db";
import { account, goals, lockedCopies, rateLimit, session, user, vaults } from "@/lib/db/schema";
import { createTestDb, START_MS } from "@/lib/db/testing";
import { Device, loadRoutes, stubBrowser } from "./devices.testing";

/* What happens to the plans when the password changes, whatever goes wrong on the way. */

let db: Db;
vi.mock("@/lib/db", () => ({ getDb: async () => db }));
let mailed: { token: string; email: string };
vi.mock("@/lib/mail", () => ({
  canSendMail: () => true,
  sendResetLink: async (_: string, link: string) => {
    const [token = "", email = ""] = link.split("#")[1]!.split(".");
    mailed = { token, email: Buffer.from(email, "base64url").toString() };
  },
}));

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = "only for the tests, 32 characters or more";
  db = await createTestDb();
  stubBrowser(await loadRoutes());
}, START_MS);
afterAll(() => {
  vi.unstubAllGlobals();
});

const EMAIL = "ann@example.com";
const [A, B, C] = ["the first password", "the second password", "the third password"];
const reasonOf = (promise: Promise<unknown>) => promise.then(() => "done", (error) => error.reason ?? String(error));

let phone: Device;
let laptop: Device;
beforeEach(async () => {
  for (const table of [user, rateLimit]) await db.delete(table);
  phone = await new Device("phone").open();
  laptop = await new Device("laptop").open();
  await phone.do((app) => app.createAccount(EMAIL, A, { sharesNew: true, sharesExisting: true }));
  phone.add("run");
  phone.add("read");
  await phone.sync();
});

const logIn = (device: Device, password: string) => device.do((app) => app.logIn(EMAIL, password));
/** Asks for the mail and uses the link in it. */
async function resetByMail(device: Device, password: string) {
  // Not more than a few an hour, but these tests take less.
  await db.delete(rateLimit);
  await device.do((app) => app.askForMail(EMAIL, "ko"));
  await device.do((app) => app.resetPassword(mailed.token, mailed.email, password));
}
const makeLink = async (device: Device, password: string) =>
  (await device.do((app) => app.makeRecoveryLink(password))).split("#")[1]!;
const onServer = async () => ({ copies: await db.$count(vaults), locked: await db.$count(lockedCopies) });

describe("changing the password on a device that is logged in", () => {
  it("keeps everything, on this device and on the others", async () => {
    await logIn(laptop, A);
    laptop.add("swim");
    await laptop.sync();
    // Not sent yet when the password changes.
    phone.add("cook");
    await phone.do((app) => app.changePassword(B));
    expect(phone.titles(true)).toEqual(["cook", "read", "run", "swim"]);
    expect(phone.state.share).toMatchObject({ needsLogin: false });

    laptop.add("sing");
    await laptop.sync();
    expect(laptop.state.share!.needsLogin).toBe(true);
    expect(await reasonOf(logIn(laptop, A))).toBe("credentials");
    await logIn(laptop, B);
    await phone.sync();
    for (const device of [phone, laptop]) expect(device.titles(true)).toEqual(["cook", "read", "run", "sing", "swim"]);
    const tablet = await new Device("tablet").open();
    await logIn(tablet, B);
    expect(tablet.titles(true)).toEqual(phone.titles(true));
  });

  it("still lets goals that were deleted go", async () => {
    await logIn(laptop, A);
    laptop.remove("run");
    await laptop.sync();
    await phone.do((app) => app.changePassword(B));
    expect(phone.titles()).toEqual(["read"]);
    phone.remove("read");
    await phone.sync();
    await logIn(laptop, B);
    expect(laptop.titles()).toEqual([]);
  });

  it("doesn't need the password from before, nor a copy on the server", async () => {
    const other = await new Device("other").open();
    // Signing up went through, but nothing after it.
    other.losesIn = 1;
    await other.do((app) => app.createAccount("bob@example.com", A, { sharesNew: true, sharesExisting: true }));
    other.add("draw");
    await other.do((app) => app.changePassword(B));
    await laptop.do((app) => app.logIn("bob@example.com", B));
    expect(laptop.titles(true)).toEqual(["draw"]);
  });

  it("can be tried again when only the answer got lost", async () => {
    phone.add("cook");
    // Its first request fetches the copy, its second one changes the password.
    phone.losesIn = 1;
    expect(await reasonOf(phone.do((app) => app.changePassword(B)))).toBe("offline");
    expect(await reasonOf(logIn(laptop, B))).toBe("done");
    await phone.do((app) => app.changePassword(B));
    phone.add("sing");
    await phone.sync();
    expect(phone.state.share!.needsLogin).toBe(false);
    await laptop.sync();
    for (const device of [phone, laptop]) expect(device.titles(true)).toEqual(["cook", "read", "run", "sing"]);
  });

  it("asks for the login when the answer got lost and another password is tried", async () => {
    phone.losesIn = 1;
    await reasonOf(phone.do((app) => app.changePassword(B)));
    expect(await reasonOf(phone.do((app) => app.changePassword(C)))).toBe("login");
    await phone.sync();
    phone.add("cook");
    await logIn(phone, B);
    expect(phone.titles(true)).toEqual(["cook", "read", "run"]);
    expect(await onServer()).toEqual({ copies: 1, locked: 0 });
  });

  it("copes with a device that changes the copy at the same time", async () => {
    await logIn(laptop, A);
    laptop.add("swim");
    phone.add("cook");
    await Promise.all([phone.do((app) => app.changePassword(B)), laptop.sync()]);
    // Whichever was first, by now the laptop is logged out.
    await laptop.sync();
    await logIn(laptop, B);
    await phone.sync();
    for (const device of [phone, laptop]) expect(device.titles(true)).toEqual(["cook", "read", "run", "swim"]);
  });
});

describe("a reset by mail", () => {
  it("loses nothing on a device that has the plans", async () => {
    await logIn(laptop, A);
    laptop.add("swim");
    await laptop.sync();
    // The phone hasn't seen the latest change.
    await resetByMail(phone, B);
    expect(phone.titles(true)).toEqual(["read", "run", "swim"]);
    await laptop.sync();
    expect(laptop.state.share!.needsLogin).toBe(true);
    await logIn(laptop, B);
    expect(laptop.titles(true)).toEqual(["read", "run", "swim"]);
    expect(await onServer()).toEqual({ copies: 1, locked: 0 });
  });

  it("starts over on a new device, until one with the plans logs in", async () => {
    await resetByMail(laptop, B);
    expect(laptop.titles()).toEqual([]);
    expect(laptop.state.share).toMatchObject({ locked: 1, sharesNew: { value: true } });
    // Enough changes for the numbers of the new copy to pass those of the old one.
    for (const title of ["one", "two", "three", "four"]) {
      laptop.add(title);
      await laptop.sync();
    }

    await phone.sync();
    expect(phone.state.share!.needsLogin).toBe(true);
    await logIn(phone, B);
    await laptop.sync();
    for (const device of [phone, laptop]) {
      expect(device.titles(true)).toEqual(["four", "one", "read", "run", "three", "two"]);
      expect(device.state.share!.locked).toBe(0);
    }
    expect(await onServer()).toEqual({ copies: 1, locked: 0 });
  });

  it("brings back what only the locked copy has, with the key of a device from before", async () => {
    await logIn(laptop, A);
    // The phone never sees this one.
    laptop.add("swim");
    await laptop.sync();
    await laptop.do((app) => app.logOutAndErase(A));
    await resetByMail(laptop, B);
    expect(laptop.titles()).toEqual([]);
    await logIn(phone, B);
    expect(phone.titles(true)).toEqual(["read", "run", "swim"]);
    expect(await onServer()).toEqual({ copies: 1, locked: 0 });
  });

  it("doesn't bring back goals that were deleted before it", async () => {
    await logIn(laptop, A);
    laptop.remove("run");
    await laptop.do((app) => app.logOutAndErase(A));
    await resetByMail(laptop, B);
    // The phone last saw the copy when it still had the goal.
    await logIn(phone, B);
    await laptop.sync();
    for (const device of [phone, laptop]) expect(device.titles()).toEqual(["read"]);
  });

  it("keeps the old copy for the earlier password", async () => {
    await phone.do((app) => app.logOutAndErase(A));
    await resetByMail(phone, B);
    phone.add("cook");
    await phone.sync();
    expect(phone.titles()).toEqual(["cook"]);
    expect(phone.state.share!.locked).toBe(1);

    expect(await reasonOf(phone.do((app) => app.openWithEarlierPassword(C)))).toBe("password");
    expect(await onServer()).toEqual({ copies: 1, locked: 1 });
    expect(await phone.do((app) => app.openWithEarlierPassword(A))).toBe(2);
    expect(phone.titles(true)).toEqual(["cook", "read", "run"]);
    expect(phone.state.share!.locked).toBe(0);
    expect(await onServer()).toEqual({ copies: 1, locked: 0 });
    await logIn(laptop, B);
    expect(laptop.titles(true)).toEqual(["cook", "read", "run"]);
  });

  it("opens it by itself when the new password is an earlier one after all", async () => {
    await phone.do((app) => app.logOutAndErase(A));
    await resetByMail(phone, B);
    phone.add("cook");
    await phone.sync();
    await phone.do((app) => app.logOut());
    await resetByMail(laptop, A);
    expect(laptop.titles(true)).toEqual(["read", "run"]);
    // Now it is the other one that waits.
    expect(laptop.state.share!.locked).toBe(1);
    expect(await laptop.do((app) => app.openWithEarlierPassword(B))).toBe(1);
    expect(laptop.titles(true)).toEqual(["cook", "read", "run"]);
  });

  it("deletes a locked copy only once its goals are safe", async () => {
    await phone.do((app) => app.logOutAndErase(A));
    await resetByMail(phone, B);
    // The list, the contents, and then no answer to sending the goals.
    phone.losesIn = 2;
    await reasonOf(phone.do((app) => app.openWithEarlierPassword(A)));
    expect((await onServer()).locked + phone.titles(true).length).toBeGreaterThan(0);
    phone.isOffline = true;
    await reasonOf(phone.do((app) => app.openWithEarlierPassword(A)));
    phone.isOffline = false;
    await phone.open();
    if (phone.state.share!.locked) await phone.do((app) => app.openWithEarlierPassword(A));
    expect(phone.titles(true)).toEqual(["read", "run"]);
    expect((await onServer()).locked).toBe(0);
  });

  it("is over when the person gives up on the old copy", async () => {
    await phone.do((app) => app.logOutAndErase(A));
    await resetByMail(phone, B);
    await phone.do((app) => app.deleteLocked());
    expect(await onServer()).toEqual({ copies: 1, locked: 0 });
    expect(phone.state.share!.locked).toBe(0);
  });

  it("asks about plans that stayed on the device after logging out", async () => {
    await phone.do((app) => app.logOut());
    expect(phone.count()).toMatchObject({ undecided: 2 });
    await resetByMail(phone, B);
    expect(phone.count()).toMatchObject({ undecided: 2, shared: 0 });
    await phone.do((app) => app.decideOnRest(true));
    await phone.sync();
    await logIn(laptop, B);
    expect(laptop.titles(true)).toEqual(["read", "run"]);
    // The locked copy holds the same goals, so opening it adds nothing.
    await phone.do((app) => app.openWithEarlierPassword(A));
    expect(phone.titles()).toEqual(["read", "run"]);
  });

  it("goes on when the answer to using the link got lost", async () => {
    await phone.do((app) => app.logOutAndErase(A));
    phone.losesIn = 1;
    expect(await reasonOf(resetByMail(phone, B))).toBe("offline");
    expect(await reasonOf(phone.do((app) => app.resetPassword(mailed.token, mailed.email, B)))).toBe("done");
    expect(phone.state.share).toMatchObject({ email: EMAIL, locked: 1 });
    // Somebody else with the used link gets nowhere.
    expect(await reasonOf(laptop.do((app) => app.resetPassword(mailed.token, mailed.email, C)))).toBe("link");
  });

  it("moves the plans of an account from the first version to the device", async () => {
    await db.delete(user);
    await db.insert(user).values({ id: "old", name: "Ann", email: EMAIL });
    const password = await hashPassword("whatever it was");
    await db.insert(account).values({ id: "a1", accountId: "old", providerId: "credential", userId: "old", password });
    const goal = { userId: "old", kind: "year" as const, startDate: "2026-01-01", endDate: "2026-12-31" };
    await db.insert(goals).values({ ...goal, title: "Read" });

    await resetByMail(laptop, B);
    expect(laptop.titles()).toEqual(["Read"]);
    expect(laptop.state).toMatchObject({ share: null, oldCopy: { userId: "old", count: 1 } });
    // Nothing is deleted before the person says so, and the new password works on another device as well.
    expect(await db.$count(goals)).toBe(1);
    const tablet = await new Device("tablet").open();
    await logIn(tablet, B);
    expect(tablet.titles()).toEqual(["Read"]);
    expect(await db.$count(vaults)).toBe(0);
  });
});

describe("the recovery link", () => {
  it("brings back everything on an empty device", async () => {
    const code = await makeLink(phone, A);
    await phone.do((app) => app.logOutAndErase(A));
    expect(phone.titles()).toEqual([]);

    expect(await laptop.do((app) => app.lookUpLink(code))).toMatchObject({ email: EMAIL });
    await laptop.do((app) => app.recoverWithLink(code, B));
    expect(laptop.titles(true)).toEqual(["read", "run"]);
    expect(laptop.state.share).toMatchObject({ hasRecovery: true, locked: 0 });
    await logIn(phone, B);
    expect(phone.titles(true)).toEqual(["read", "run"]);
    expect(await onServer()).toEqual({ copies: 1, locked: 0 });
  });

  it("still works after the password changed", async () => {
    const code = await makeLink(phone, A);
    await phone.do((app) => app.changePassword(B));
    phone.add("cook");
    await phone.sync();
    await phone.do((app) => app.changePassword(C));
    await phone.do((app) => app.logOutAndErase(C));
    await laptop.do((app) => app.recoverWithLink(code, A));
    expect(laptop.titles(true)).toEqual(["cook", "read", "run"]);
    // And once more.
    await phone.do((app) => app.recoverWithLink(code, B));
    expect(phone.titles(true)).toEqual(["cook", "read", "run"]);
  });

  it("still works after a reset by mail on a device with the plans", async () => {
    const code = await makeLink(phone, A);
    await resetByMail(phone, B);
    await laptop.do((app) => app.recoverWithLink(code, C));
    expect(laptop.titles(true)).toEqual(["read", "run"]);
  });

  it("opens the locked copy after a reset by mail without the plans", async () => {
    const code = await makeLink(phone, A);
    await phone.do((app) => app.logOutAndErase(A));
    await resetByMail(laptop, B);
    expect(laptop.state.share).toMatchObject({ hasRecovery: false, locked: 1 });

    expect(await laptop.do((app) => app.lookUpLink(code))).toEqual({
      ...{ userId: laptop.state.share!.userId, email: EMAIL, isLocked: true },
    });
    expect(await reasonOf(phone.do((app) => app.recoverWithLink(code, C)))).toBe("link");
    expect(await reasonOf(phone.do((app) => app.openWithLink(code)))).toBe("login");
    expect(await laptop.do((app) => app.openWithLink(code))).toBe(2);
    expect(laptop.titles(true)).toEqual(["read", "run"]);
    expect(await laptop.do((app) => app.lookUpLink(code))).toBeNull();
  });

  it("is made only with the right password, and the newest one counts", async () => {
    expect(await reasonOf(makeLink(phone, B))).toBe("password");
    expect(phone.state.share!.hasRecovery).toBe(false);
    const first = await makeLink(phone, A);
    const second = await makeLink(phone, A);
    expect(await laptop.do((app) => app.lookUpLink(first))).toBeNull();
    expect(await reasonOf(laptop.do((app) => app.recoverWithLink(first, B)))).toBe("link");
    await logIn(laptop, A);
    expect(laptop.state.share!.hasRecovery).toBe(true);
    await phone.do((app) => app.dropRecoveryLink());
    await laptop.sync();
    expect(laptop.state.share!.hasRecovery).toBe(false);
    expect(await laptop.do((app) => app.lookUpLink(second))).toBeNull();
  });

  it("can be used again when the answer got lost", async () => {
    const code = await makeLink(phone, A);
    laptop.losesIn = 1;
    expect(await reasonOf(laptop.do((app) => app.recoverWithLink(code, B)))).toBe("offline");
    await laptop.do((app) => app.recoverWithLink(code, B));
    expect(laptop.titles(true)).toEqual(["read", "run"]);
  });
});

describe("taking the plans off a device", () => {
  it("takes the password that brings them back", async () => {
    phone.add("cook");
    expect(await reasonOf(phone.do((app) => app.logOutAndErase(B)))).toBe("password");
    expect(phone.titles(true)).toEqual(["cook", "read", "run"]);
    expect(phone.state.share!.needsLogin).toBe(false);

    phone.isOffline = true;
    expect(await reasonOf(phone.do((app) => app.logOutAndErase(A)))).toBe("offline");
    expect(phone.titles(true)).toEqual(["cook", "read", "run"]);
    phone.isOffline = false;

    await phone.do((app) => app.logOutAndErase(A));
    expect(phone.titles()).toEqual([]);
    expect(phone.state.share).toBeNull();
    expect(await db.$count(session)).toBe(0);
    await logIn(phone, A);
    expect(phone.titles(true)).toEqual(["cook", "read", "run"]);
  });

  it("is refused when the password was reset elsewhere", async () => {
    await resetByMail(laptop, B);
    for (const password of [A, B]) expect(await reasonOf(phone.do((app) => app.logOutAndErase(password)))).toBe("login");
    expect(phone.titles(true)).toEqual(["read", "run"]);
  });
});

/* ---- In any order ---- */

/** Always the same numbers for the same seed. */
function randomFrom(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  return { next, below: (end: number) => Math.floor(next() * end), pick: <T>(all: T[]) => all[Math.floor(next() * all.length)]! };
}

const POOL = [A, B, C, "the fourth password"];
const EXPECTED = ["offline", "failed", "login", "credentials", "password", "link", "unreadable"];

async function liveThrough(seed: number, steps: number) {
  const { next, below, pick } = randomFrom(seed);
  const devices = [phone, laptop, await new Device("tablet").open()];
  const removed = new Set<string>();
  /** Removed from the shared copy as well, or going to be. */
  const gone = new Set<string>();
  const links: string[] = [];
  const story: string[] = [];
  let count = 0;

  const attempt = async (device: Device, name: string, run: () => Promise<unknown>) => {
    const way = next();
    if (way < 0.2) device.losesIn = below(6);
    else if (way < 0.27) device.isOffline = true;
    const trouble = device.isOffline ? " (offline)" : device.losesIn < Infinity ? ` (loses ${device.losesIn})` : "";
    const result = await reasonOf(run());
    device.isOffline = false;
    device.losesIn = Infinity;
    story.push(`${device.name} ${name}${trouble}: ${result}`);
    if (result !== "done" && !EXPECTED.includes(result)) throw new Error(`${result}\n${story.join("\n")}`);
  };

  const step = async (device: Device) => {
    const password = pick(POOL);
    const kind = below(100);
    if (kind < 22) {
      const title = `g${++count}`;
      device.add(title);
      story.push(`${device.name} adds ${title}`);
    } else if (kind < 30) {
      const titles = device.titles();
      if (!titles.length) return;
      const title = pick(titles);
      if (device.titles(true).includes(title)) gone.add(title);
      device.remove(title);
      removed.add(title);
      story.push(`${device.name} removes ${title}`);
    } else if (kind < 48) await attempt(device, "syncs", device.sync);
    else if (kind < 52) await device.open();
    else if (kind < 60) await attempt(device, `changes to ${password}`, () => device.do((app) => app.changePassword(password)));
    // Every other history does without, because after a reset nobody can tell what had been deleted.
    else if (kind < 68 && seed % 2) await attempt(device, `resets to ${password}`, () => resetByMail(device, password));
    else if (kind < 84) await attempt(device, `logs in with ${password}`, () => logIn(device, password));
    else if (kind < 87) {
      const { goals: before, share } = device.state;
      await attempt(device, "logs out", () => device.do((app) => app.logOut()));
      // Then it no longer tells the others what it deleted.
      if (!device.state.share && share?.removed.length) for (const title of removed) gone.delete(title);
      expect(device.state.goals.size).toBeGreaterThanOrEqual(before.size);
    } else if (kind < 91) {
      const only = [...device.titles(false), ...[...device.state.goals.values()].filter((g) => g.isShared === null).map((g) => g.title)];
      await attempt(device, `erases with ${password}`, () => device.do((app) => app.logOutAndErase(password)));
      // Goals that were never shared go with it, as announced.
      if (!device.state.share && !device.state.goals.size) for (const title of only) removed.add(title);
    } else if (kind < 94) {
      await attempt(device, `makes a link with ${password}`, async () => links.push(await makeLink(device, password)));
    } else if (kind < 97 && links.length) {
      const code = pick(links);
      await attempt(device, `recovers to ${password}`, () => device.do((app) => app.recoverWithLink(code, password)));
    } else await attempt(device, `opens with ${password}`, () => device.do((app) => app.openWithEarlierPassword(password)));
  };

  for (let i = 0; i < steps; i++) {
    if (next() < 0.2) {
      const [first, second] = [below(3), below(2)];
      await Promise.all([step(devices[first]!), step(devices[(first + 1 + second) % 3]!)]);
    } else await step(pick(devices));
  }

  // In the end, everyone logs in with the password that works, and opens what is still locked.
  const last = await new Device("last").open();
  let works = "";
  for (const password of POOL) if ((await reasonOf(logIn(last, password))) === "done") works = password;
  if (!works) throw new Error(`No password works.\n${story.join("\n")}`);
  devices.push(last);
  for (const device of devices) {
    await device.open();
    await logIn(device, works);
    for (const password of POOL) {
      if (device.state.share!.locked) await reasonOf(device.do((app) => app.openWithEarlierPassword(password)));
    }
  }
  for (const device of [...devices, ...devices]) await device.sync();
  return { devices, removed, gone, count, story };
}

/** `HISTORIES=100 FIRST=1000 npx vitest run src/lib/share/flows.test.ts -t order` tries more. */
const FIRST = Number(process.env.FIRST ?? 1);
const HISTORIES = Number(process.env.HISTORIES ?? 3);

describe("whatever happens, in whatever order", () => {
  it.each(Array.from({ length: HISTORIES }, (_, i) => FIRST + i))("no goal is lost, and none comes back (%i)", async (seed) => {
    const { devices, removed, gone, count, story } = await liveThrough(seed, 30);
    const told = `\n${story.join("\n")}`;
    const everywhere = new Set(devices.flatMap((device) => device.titles()));
    const expected = ["read", "run", ...Array.from({ length: count }, (_, i) => `g${i + 1}`)].filter((t) => !removed.has(t));
    expect(expected.filter((title) => !everywhere.has(title)), told).toEqual([]);
    for (const device of devices) {
      expect(device.state.share, told).toMatchObject({ needsLogin: false, locked: 0 });
      expect(device.titles(true), told).toEqual(devices[0]!.titles(true));
    }
    const [copy] = await db.select({ firstVersion: vaults.firstVersion }).from(vaults);
    if (copy!.firstVersion === 1) expect(devices[0]!.titles(true).filter((title) => gone.has(title)), told).toEqual([]);
    else expect(seed % 2, told).toBe(1);
  });
});
