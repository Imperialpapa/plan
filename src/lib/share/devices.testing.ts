/** For tests: several devices of one person, running the real app code against the real routes. */
import { AsyncLocalStorage } from "node:async_hooks";
import { vi } from "vitest";
import type { StoredGoal } from "../device/goals";
import { countGoals, type DeviceState, EMPTY, withGoals } from "../device/state";
import type { PasswordKeys } from "./crypto";

type Handler = (request: Request) => Promise<Response>;
type Routes = Record<string, Partial<Record<string, Handler>>>;

const ORIGIN = "http://localhost:3000";
const DAY = { startDate: "2026-12-29", endDate: "2026-12-29", repeatDays: 0 };

/** Which device is running. Several can do so at the same time. */
const current = new AsyncLocalStorage<Device>();

/** Making keys from a password is slow on purpose. */
const keys = new Map<string, Promise<PasswordKeys>>();

export async function loadRoutes(): Promise<Routes> {
  const [auth, share, password, locked, recovery, reset, oldPlans] = await Promise.all([
    import("@/app/api/auth/[...all]/route"),
    import("@/app/api/share/route"),
    import("@/app/api/password/route"),
    import("@/app/api/locked/route"),
    import("@/app/api/recovery/route"),
    import("@/app/api/reset/route"),
    import("@/app/api/old-plans/route"),
  ]);
  return {
    ...{ "/api/auth": auth, "/api/share": share, "/api/password": password, "/api/locked": locked },
    ...{ "/api/recovery": recovery, "/api/reset": reset, "/api/old-plans": oldPlans },
  };
}

/** What a browser offers the app, for whichever device is running. */
export function stubBrowser(routes: Routes) {
  vi.stubGlobal("navigator", { locks: { request: (_: string, run: () => Promise<unknown>) => current.getStore()!.inTurn(run) } });
  vi.stubGlobal("window", { location: { origin: ORIGIN } });
  vi.stubGlobal("fetch", (path: string, init: RequestInit) => current.getStore()!.fetch(routes, path, init));
}

async function loadApp(device: Device) {
  vi.resetModules();
  vi.doMock("../device/store", () => ({
    load: async () => undefined,
    getState: () => device.state,
    subscribe: () => () => undefined,
    update: async (change: (state: DeviceState, at: number) => DeviceState) => {
      await null;
      const before = device.state;
      const at = Math.max(Date.now(), before.clock + 1);
      const after = change(before, at);
      if (after !== before) device.state = { ...after, clock: Math.max(at, after.clock) };
      await null;
      return device.state;
    },
  }));
  vi.doMock("./crypto", async (original) => {
    const real = await original<typeof import("./crypto")>();
    const keysFromPassword = (email: string, password: string) => {
      const id = `${real.normalizeEmail(email)} ${password}`;
      if (!keys.has(id)) keys.set(id, real.keysFromPassword(email, password));
      return keys.get(id)!;
    };
    return { ...real, keysFromPassword };
  });
  const [{ askForMail }, account, sync, unlock, recovery] = await Promise.all([
    import("./api"),
    import("./account"),
    import("./sync"),
    import("./unlock"),
    import("./recovery"),
  ]);
  return { askForMail, ...account, ...sync, ...unlock, ...recovery };
}
type App = Awaited<ReturnType<typeof loadApp>>;

export class Device {
  state: DeviceState = EMPTY;
  cookie = "";
  isOffline = false;
  /** Counts down with every request. At zero the server still does its part, but the answer never arrives. */
  losesIn = Infinity;
  private app!: App;
  private last: Promise<unknown> = Promise.resolve();

  constructor(readonly name: string) {}

  /** Opens the app. What it had only in memory is gone, as after closing it. */
  async open(): Promise<this> {
    this.app = await loadApp(this);
    this.last = Promise.resolve();
    return this;
  }

  /** Runs something in the app of this device. */
  do<T>(run: (app: App) => Promise<T>): Promise<T> {
    return current.run(this, () => run(this.app));
  }
  sync = () => this.do((app) => app.sync());

  /* ---- What the browser does ---- */

  inTurn(run: () => Promise<unknown>) {
    const turn = this.last.then(run, run);
    this.last = turn.catch(() => undefined);
    return turn;
  }

  async fetch(routes: Routes, path: string, init: RequestInit): Promise<Response> {
    if (this.isOffline) throw new TypeError("Failed to fetch");
    const isLost = --this.losesIn < 0;
    const url = new URL(path, ORIGIN);
    const route = Object.entries(routes).find(([start]) => url.pathname.startsWith(start));
    const answer = await route![1][init.method!]!(
      new Request(url, {
        method: init.method,
        body: init.body,
        headers: {
          ...(init.headers as Record<string, string>),
          Origin: ORIGIN,
          Cookie: this.cookie,
          // Every request from somewhere else, so that the limits don't get in the way.
          "X-Forwarded-For": Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 250)).join("."),
          "X-Real-Ip": String(Math.random()),
        },
      }),
    );
    if (isLost) {
      this.losesIn = Infinity;
      throw new TypeError("Failed to fetch");
    }
    const cookie = answer.headers.get("set-cookie");
    if (cookie) this.cookie = /max-age=0/i.test(cookie) ? "" : cookie.split(";")[0]!;
    return answer;
  }

  /* ---- What the person does ---- */

  add(title: string, isShared: boolean | null = this.state.share ? true : null): string {
    const at = Math.max(Date.now(), this.state.clock + 1);
    const goal: StoredGoal = {
      ...{ id: crypto.randomUUID(), kind: "day", title, note: "", parentId: null, ...DAY },
      ...{ metric: "check", target: null, unit: "", closedOn: null, createdAt: at, changedAt: at, logs: {}, isShared },
    };
    this.change(new Map(this.state.goals).set(goal.id, goal), at);
    return goal.id;
  }

  remove(title: string) {
    const goals = new Map([...this.state.goals].filter(([, goal]) => goal.title !== title));
    this.change(goals, Math.max(Date.now(), this.state.clock + 1));
  }

  private change(goals: DeviceState["goals"], at: number) {
    this.state = { ...withGoals(this.state, goals), clock: at };
  }

  /** The titles, in order. With `isShared`, only of goals that are shared. */
  titles(isShared?: boolean): string[] {
    const goals = [...this.state.goals.values()].filter((goal) => isShared === undefined || goal.isShared === isShared);
    return goals.map(({ title }) => title).sort();
  }
  count = () => countGoals(this.state.goals);
}
