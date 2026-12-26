import { describe, expect, it } from "vitest";
import {
  addDays,
  countWeekdays,
  diffDays,
  eachDay,
  EVERY_DAY,
  hasWeekday,
  isDate,
  monthEnd,
  weekdayOf,
} from "./dates";
import { getToday } from "./device/today";

describe("isDate", () => {
  it("accepts real dates only", () => {
    expect(isDate("2026-12-26")).toBe(true);
    expect(isDate("2028-02-29")).toBe(true);
    expect(isDate("2026-02-29")).toBe(false);
    expect(isDate("2026-02-31")).toBe(false);
    expect(isDate("2026-13-01")).toBe(false);
    expect(isDate("1999-12-31")).toBe(false);
    expect(isDate("2026-1-1")).toBe(false);
    expect(isDate(undefined)).toBe(false);
    expect(isDate(["2026-01-01"])).toBe(false);
  });
});

describe("calendar arithmetic", () => {
  it("crosses months, years and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(diffDays("2026-01-01", "2026-12-31")).toBe(364);
    expect(diffDays("2026-12-26", "2026-12-24")).toBe(-2);
    expect(monthEnd(2026, 2)).toBe("2026-02-28");
    expect(monthEnd(2026, 12)).toBe("2026-12-31");
  });

  it("knows weekdays", () => {
    expect(weekdayOf("2026-12-26")).toBe(6);
    expect(weekdayOf("2026-12-27")).toBe(0);
  });

  it("counts weekdays the same way as walking the days", () => {
    const masks = [EVERY_DAY, 0b0111110, 0b1000001, 0b0001000];
    for (const mask of masks) {
      for (const [from, to] of [
        ["2026-12-01", "2026-12-31"],
        ["2026-12-26", "2026-12-26"],
        ["2026-01-05", "2026-01-19"],
        ["2026-12-26", "2026-12-20"],
      ]) {
        const walked = eachDay(from, to).filter((d) => hasWeekday(mask, weekdayOf(d))).length;
        expect(countWeekdays(from, to, mask)).toBe(walked);
      }
    }
  });
});

describe("getToday", () => {
  it("is the day on the device's own calendar", () => {
    expect(getToday(new Date(2026, 11, 27, 0, 5))).toBe("2026-12-27");
    expect(getToday(new Date(2026, 0, 1, 23, 59))).toBe("2026-01-01");
  });
});
