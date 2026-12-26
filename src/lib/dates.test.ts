import { describe, expect, it } from "vitest";
import {
  addDays,
  countWeekdays,
  diffDays,
  eachDay,
  EVERY_DAY,
  hasWeekday,
  isDate,
  isTimeZone,
  monthEnd,
  todayIn,
  weekdayOf,
} from "./dates";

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

describe("todayIn", () => {
  it("uses the person's own calendar day", () => {
    const instant = new Date("2026-12-26T16:30:00Z");
    expect(todayIn("Asia/Seoul", instant)).toBe("2026-12-27");
    expect(todayIn("America/New_York", instant)).toBe("2026-12-26");
  });

  it("rejects made-up zones", () => {
    expect(isTimeZone("Asia/Seoul")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(isTimeZone(undefined)).toBe(false);
  });
});
