import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAttemptCounter } from "./attempts";
import type { Db } from "./db";
import { rateLimit } from "./db/schema";
import { createTestDb, START_MS } from "./db/testing";

const RULE = { window: 10, max: 3 };
const ADDRESS = "203.0.113.7|/sign-in/email";
const NOON = Date.UTC(2026, 11, 26, 12);

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
}, START_MS);

beforeEach(async () => {
  await db.delete(rateLimit);
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
});
afterEach(() => {
  vi.useRealTimers();
});

const tryFrom = (address: string) => createAttemptCounter(db, "secret").consume(address, RULE);
const wait = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);

describe("counting attempts to log in", () => {
  it("stops after a few and says how long to wait", async () => {
    for (let i = 0; i < 3; i++) expect((await tryFrom(ADDRESS)).allowed).toBe(true);
    wait(4);
    expect(await tryFrom(ADDRESS)).toEqual({ allowed: false, retryAfter: 6 });
    expect((await tryFrom("198.51.100.1|/sign-in/email")).allowed).toBe(true);
  });

  it("starts over once the time has passed", async () => {
    for (let i = 0; i < 4; i++) await tryFrom(ADDRESS);
    wait(10);
    expect((await tryFrom(ADDRESS)).allowed).toBe(true);
    expect((await tryFrom(ADDRESS)).allowed).toBe(true);
    expect((await tryFrom(ADDRESS)).allowed).toBe(true);
    expect((await tryFrom(ADDRESS)).allowed).toBe(false);
  });

  it("counts attempts made at the same moment", async () => {
    const answers = await Promise.all(Array.from({ length: 10 }, () => tryFrom(ADDRESS)));
    expect(answers.filter((answer) => answer.allowed)).toHaveLength(3);
  });

  it("doesn't write down where the attempts came from", async () => {
    await tryFrom(ADDRESS);
    const rows = await db.select().from(rateLimit);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain("203.0.113.7");
  });

  it("drops counters nobody has touched for an hour", async () => {
    await tryFrom(ADDRESS);
    wait(59 * 60);
    await tryFrom("198.51.100.1|/sign-in/email");
    expect(await db.select().from(rateLimit)).toHaveLength(2);
    wait(2 * 60);
    await tryFrom("198.51.100.2|/sign-in/email");
    expect(await db.select().from(rateLimit)).toHaveLength(2);
  });
});
