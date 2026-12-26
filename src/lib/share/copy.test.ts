import { describe, expect, it } from "vitest";
import * as change from "../device/goals";
import type { Goals, StoredGoal } from "../device/goals";
import { type DeviceState, EMPTY, type Share, withAllShared, withCopy, withGoals } from "../device/state";
import { latestIn, mergeCopy, mergeSharesNew, readCopy, writeCopy } from "./copy";

const TODAY = "2026-06-30";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const YES = { value: true, at: 1 };

const goal = (n: number, over: Partial<StoredGoal> = {}): StoredGoal => ({
  id: id(n),
  kind: "month",
  title: `Goal ${n}`,
  note: "",
  parentId: null,
  startDate: "2026-06-01",
  endDate: "2026-06-30",
  repeatDays: 0,
  metric: "count",
  target: 10,
  unit: "",
  closedOn: null,
  createdAt: n,
  changedAt: n,
  logs: {},
  isShared: true,
  ...over,
});
const goalsOf = (...all: StoredGoal[]): Goals => new Map(all.map((g) => [g.id, g]));

/** Two or more devices and the copy they share. Everything but the network is the app's own code. */
class Devices {
  copy = { text: writeCopy(new Map(), YES).text, version: 1 };
  private all = new Map<string, DeviceState>();

  goals = (name: string) => this.get(name).goals;
  titles = (name: string) => [...this.goals(name).values()].map((g) => g.title).sort();
  sharedTitles = () => readCopy(this.copy.text).goals.map((g) => g.title).sort();

  /** Something the person does on one device, online or not. */
  change(name: string, run: (goals: Goals) => Goals) {
    this.settle(name, (state) => withGoals(state, run(state.goals)));
  }

  settle(name: string, run: (state: DeviceState) => DeviceState) {
    this.all.set(name, run(this.get(name)));
  }

  sync(...names: string[]) {
    for (const name of names) {
      const before = this.get(name);
      const state = withCopy(before, before.share!, readCopy(this.copy.text), this.copy.version, "");
      const share = state.share!;
      const { text, ids } = writeCopy(state.goals, share.sharesNew, share.others);
      if (text !== this.copy.text) this.copy = { text, version: this.copy.version + 1 };
      this.all.set(name, { ...state, share: { ...share, version: this.copy.version, known: ids, removed: [] } });
    }
  }

  private get(name: string): DeviceState {
    const share = { version: 0, known: [], removed: [], others: [], sharesNew: YES } as unknown as Share;
    return this.all.get(name) ?? { ...EMPTY, share };
  }
}

const add = (g: StoredGoal) => (goals: Goals) => new Map(goals).set(g.id, g);
const rename = (n: number, title: string, at: number) => (goals: Goals) =>
  new Map(goals).set(id(n), { ...goals.get(id(n))!, title, changedAt: at });

describe("the text of the shared copy", () => {
  it("holds shared goals only, and nothing that belongs to the device", () => {
    const goals = goalsOf(goal(1), goal(2, { isShared: false, title: "Secret" }), goal(3, { isShared: null }));
    const { text, ids } = writeCopy(goals, YES);
    expect(ids).toEqual([id(1)]);
    expect(text).not.toContain("Secret");
    expect(text).not.toContain("isShared");
  });

  it("does not depend on the order things were added in", () => {
    const one = goal(1, { logs: { "2026-06-02": { amount: 1, at: 5 }, "2026-06-01": { amount: 2, at: 6 } } });
    const other = goal(1, { logs: { "2026-06-01": { amount: 2, at: 6 }, "2026-06-02": { amount: 1, at: 5 } } });
    expect(writeCopy(goalsOf(one, goal(2)), YES)).toEqual(writeCopy(goalsOf(goal(2), other), YES));
  });

  it("comes back as it went in", () => {
    const goals = goalsOf(goal(1, { logs: { [TODAY]: { amount: 2.5, at: 9 } }, parentId: id(7), closedOn: TODAY }));
    const copy = readCopy(writeCopy(goals, YES).text);
    expect(mergeCopy(new Map(), copy, [], [])).toEqual(goals);
    expect(latestIn(copy)).toBe(9);
    expect(latestIn(readCopy(writeCopy(new Map(), { value: false, at: 3 }).text))).toBe(3);
  });

  it("is refused when it was written by a newer app or makes no sense", () => {
    const { text } = writeCopy(goalsOf(goal(1)), YES);
    expect(() => readCopy(text.replace('"format":1', '"format":2'))).toThrow();
    expect(() => readCopy(text.replace("2026-06-30", "2026-06-31"))).toThrow();
    expect(() => readCopy("[]")).toThrow();
  });
});

describe("devices that share", () => {
  it("end up with the same goals", () => {
    const d = new Devices();
    d.change("phone", add(goal(1)));
    d.change("pc", add(goal(2)));
    d.sync("phone", "pc", "phone");
    expect(d.titles("phone")).toEqual(["Goal 1", "Goal 2"]);
    expect(d.titles("pc")).toEqual(["Goal 1", "Goal 2"]);
  });

  it("settle down once nothing changes", () => {
    const d = new Devices();
    d.change("phone", add(goal(1)));
    d.sync("phone", "pc");
    const { version } = d.copy;
    const before = d.goals("pc");
    d.sync("phone", "pc", "phone", "pc");
    expect(d.copy.version).toBe(version);
    // The very same goals, so nothing is written or drawn again.
    expect(d.goals("pc")).toBe(before);
  });

  it("keep the later of two edits, whichever arrives first", () => {
    for (const order of [["phone", "pc", "phone"], ["pc", "phone", "pc"]]) {
      const d = new Devices();
      d.change("phone", add(goal(1)));
      d.sync("phone", "pc");
      d.change("phone", rename(1, "Earlier", 100));
      d.change("pc", rename(1, "Later", 200));
      d.sync(...order);
      expect([d.titles("phone"), d.titles("pc")]).toEqual([["Later"], ["Later"]]);
    }
  });

  it("agree even when two edits carry the same time", () => {
    const d = new Devices();
    d.change("phone", add(goal(1)));
    d.sync("phone", "pc");
    d.change("phone", rename(1, "A", 100));
    d.change("pc", rename(1, "B", 100));
    d.sync("phone", "pc", "phone", "pc");
    expect(d.titles("phone")).toEqual(d.titles("pc"));
  });

  it("combine logs made on different days, and an edit with a log", () => {
    const d = new Devices();
    d.change("phone", add(goal(1)));
    d.sync("phone", "pc");
    d.change("phone", (goals) => change.addLog(goals, id(1), "2026-06-10", 3, TODAY, 100));
    d.change("pc", (goals) => change.addLog(goals, id(1), "2026-06-11", 4, TODAY, 101));
    d.change("pc", rename(1, "Renamed", 102));
    d.sync("pc", "phone", "pc");
    for (const name of ["phone", "pc"]) {
      const entry = change.planOf(d.goals(name)).byId.get(id(1))!;
      expect(entry.goal.title).toBe("Renamed");
      expect([...entry.logs]).toEqual(expect.arrayContaining([["2026-06-10", 3], ["2026-06-11", 4]]));
    }
  });

  it("hear about a log that was taken back", () => {
    const d = new Devices();
    d.change("phone", add(goal(1, { logs: { [TODAY]: { amount: 3, at: 5 } } })));
    d.sync("phone", "pc");
    d.change("phone", (goals) => change.setLog(goals, id(1), TODAY, 0, TODAY, 6));
    d.sync("phone", "pc");
    expect(change.planOf(d.goals("pc")).byId.get(id(1))!.logs.size).toBe(0);
  });
});

describe("taking a goal away", () => {
  const pair = () => {
    const d = new Devices();
    d.change("phone", add(goal(1)));
    d.change("phone", add(goal(2)));
    d.sync("phone", "pc");
    return d;
  };

  it("deletes it everywhere, even if another device edited it meanwhile", () => {
    const d = pair();
    d.change("phone", (goals) => change.deleteGoal(goals, id(1), 100));
    d.change("pc", rename(1, "Edited later", 999));
    d.sync("pc", "phone", "pc");
    expect([d.titles("phone"), d.titles("pc"), d.sharedTitles()]).toEqual([["Goal 2"], ["Goal 2"], ["Goal 2"]]);
    // It doesn't come back.
    d.sync("phone", "pc", "phone");
    expect(d.sharedTitles()).toEqual(["Goal 2"]);
  });

  it("keeps a private goal on its own device only", () => {
    const d = pair();
    d.change("phone", (goals) => change.setShared(goals, id(1), false));
    d.sync("phone", "pc", "phone");
    expect(d.titles("phone")).toEqual(["Goal 1", "Goal 2"]);
    expect(d.titles("pc")).toEqual(["Goal 2"]);
    expect(d.copy.text).not.toContain("Goal 1");
    // Changing it later stays private too.
    d.change("phone", rename(1, "Still private", 500));
    d.sync("phone", "pc");
    expect(d.copy.text).not.toContain("Still private");
    expect(d.titles("pc")).toEqual(["Goal 2"]);
  });

  it("brings it back when it is shared again", () => {
    const d = pair();
    d.change("phone", (goals) => change.setShared(goals, id(1), false));
    d.sync("phone", "pc");
    d.change("phone", (goals) => change.setShared(goals, id(1), true));
    d.sync("phone", "pc");
    expect(d.titles("pc")).toEqual(["Goal 1", "Goal 2"]);
  });

  it("never touches what is private on this device, whatever the others share", () => {
    const d = pair();
    d.change("phone", (goals) => change.setShared(goals, id(1), false));
    // The PC, not yet up to date, keeps working on it and shares it.
    d.change("pc", rename(1, "From the PC", 300));
    d.sync("pc", "phone", "pc");
    expect(d.goals("phone").get(id(1))).toMatchObject({ title: "Goal 1", isShared: false });
    expect(d.titles("pc")).toEqual(["Goal 2"]);
  });

  it("does not mistake a goal it has not sent yet for one that was removed", () => {
    const d = pair();
    d.change("pc", add(goal(3)));
    d.change("phone", (goals) => change.deleteGoal(goals, id(1), 100));
    d.sync("phone", "pc", "phone");
    expect([d.titles("phone"), d.titles("pc")]).toEqual([["Goal 2", "Goal 3"], ["Goal 2", "Goal 3"]]);
  });

  it("lets a child stand alone where its parent is not shared", () => {
    const d = new Devices();
    d.change("phone", add(goal(1, { kind: "year", endDate: "2026-12-31", isShared: false })));
    d.change("phone", add(goal(2, { parentId: id(1) })));
    d.sync("phone", "pc");
    expect(change.planOf(d.goals("pc")).byId.get(id(2))!.parent).toBeNull();
    expect(change.planOf(d.goals("phone")).byId.get(id(2))!.parent?.goal.title).toBe("Goal 1");
  });
});

describe("the same goal, private here and shared there", () => {
  const ON_PHONE = "2026-06-11";
  const ON_PC = "2026-06-12";
  /** The person brought it to both devices, logged something on each and shares it on the PC only. */
  const pair = () => {
    const d = new Devices();
    d.change("phone", add(goal(1, { isShared: false, logs: { [ON_PHONE]: { amount: 1, at: 10 } } })));
    d.change("pc", add(goal(1, { logs: { [ON_PC]: { amount: 2, at: 20 } } })));
    d.sync("pc", "phone", "pc", "phone");
    return d;
  };
  const daysOn = (d: Devices, name: string) => Object.keys(d.goals(name).get(id(1))?.logs ?? {}).sort();

  it("stays two versions that leave each other alone", () => {
    const d = pair();
    expect([daysOn(d, "phone"), daysOn(d, "pc")]).toEqual([[ON_PHONE], [ON_PC]]);
    d.change("phone", add(goal(2)));
    d.change("pc", rename(1, "Renamed on the PC", 30));
    d.sync("phone", "pc", "phone", "pc");
    expect(d.titles("phone")).toEqual(["Goal 1", "Goal 2"]);
    expect(d.titles("pc")).toEqual(["Goal 2", "Renamed on the PC"]);
    expect(d.copy.text).not.toContain(ON_PHONE);
  });

  it("becomes one when the private version is shared too", () => {
    const d = pair();
    d.change("phone", (goals) => change.setShared(goals, id(1), true));
    // Right away: the PC may be gone by now, and what it had is only in the copy.
    expect(daysOn(d, "phone")).toEqual([ON_PHONE, ON_PC]);
    d.sync("phone", "pc");
    expect(daysOn(d, "pc")).toEqual([ON_PHONE, ON_PC]);
  });

  it("is the shared one once the private version is deleted", () => {
    const d = pair();
    d.change("phone", (goals) => change.deleteGoal(goals, id(1), 100));
    expect(d.goals("phone").get(id(1))?.isShared).toBe(true);
    expect(daysOn(d, "phone")).toEqual([ON_PC]);
    d.change("phone", (goals) => change.deleteGoal(goals, id(1), 200));
    d.sync("phone", "pc");
    expect([d.titles("phone"), d.titles("pc")]).toEqual([[], []]);
  });

  it("goes away on the other device without losing anything when all is kept to this one", () => {
    const d = pair();
    d.settle("phone", (state) => withAllShared(state, false));
    d.sync("phone", "pc", "phone");
    expect(d.goals("phone").get(id(1))?.isShared).toBe(false);
    expect(daysOn(d, "phone")).toEqual([ON_PHONE, ON_PC]);
    expect([d.titles("pc"), d.sharedTitles()]).toEqual([[], []]);
  });

  it("no longer matters when the other device takes its version away", () => {
    const d = pair();
    d.change("pc", (goals) => change.deleteGoal(goals, id(1), 100));
    d.sync("pc", "phone", "pc");
    expect([daysOn(d, "phone"), d.titles("pc"), d.sharedTitles()]).toEqual([[ON_PHONE], [], []]);
  });
});

describe("a device that joins", () => {
  it("combines the goals it already had with the shared ones", () => {
    const d = new Devices();
    d.change("phone", add(goal(1, { title: "Newer", changedAt: 50 })));
    d.sync("phone");
    // The same goal from before, not decided on yet, and one that only this device has.
    d.change("pc", add(goal(1, { title: "Older", isShared: null })));
    d.change("pc", add(goal(2, { isShared: null })));
    d.sync("pc");
    expect(d.goals("pc").get(id(1))).toMatchObject({ title: "Newer", isShared: true });
    expect(d.goals("pc").get(id(2))?.isShared).toBeNull();
    expect(d.sharedTitles()).toEqual(["Newer"]);
  });
});

describe("the answer for new goals", () => {
  it("is the one given last", () => {
    expect(mergeSharesNew({ value: true, at: 1 }, { value: false, at: 2 }).value).toBe(false);
    expect(mergeSharesNew({ value: true, at: 3 }, { value: false, at: 2 }).value).toBe(true);
  });
});
