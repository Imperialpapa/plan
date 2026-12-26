import { describe, expect, it } from "vitest";
import { habitEnd, startWithin, yearToPlan } from "./defaults";

describe("defaults for a new goal", () => {
  it("plans this year, and from December the next one", () => {
    expect(yearToPlan("2026-11-30")).toBe(2026);
    expect(yearToPlan("2026-12-01")).toBe(2027);
  });

  it("starts today inside the current period, and on its first day otherwise", () => {
    expect(startWithin("2026-01-01", "2026-12-31", "2026-07-15")).toBe("2026-07-15");
    expect(startWithin("2027-01-01", "2027-12-31", "2026-07-15")).toBe("2027-01-01");
    expect(startWithin("2025-01-01", "2025-12-31", "2026-07-15")).toBe("2025-01-01");
  });

  it("gives a habit at least three months", () => {
    expect(habitEnd("2026-03-01")).toBe("2026-12-31");
    expect(habitEnd("2026-12-26")).toBe("2027-12-31");
  });
});
