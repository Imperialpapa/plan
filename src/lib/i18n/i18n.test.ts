import { describe, expect, it } from "vitest";
import type { Goal } from "../plan";
import { getI18nFor } from ".";
import { localeFromHeader, resolveLocale } from "./config";

describe("choosing a language", () => {
  it("follows the device setting until one is picked", () => {
    expect(resolveLocale(undefined, "ko-KR,ko;q=0.9,en-US;q=0.8")).toBe("ko");
    expect(resolveLocale(undefined, "en-US,en;q=0.9,ko;q=0.8")).toBe("en");
    expect(resolveLocale("en", "ko-KR,ko;q=0.9")).toBe("en");
    expect(resolveLocale("ko", "en-US")).toBe("ko");
    expect(resolveLocale("fr", "ko")).toBe("ko");
  });

  it("respects the order of preference, whatever order it is written in", () => {
    expect(localeFromHeader("ja,en;q=0.5,ko;q=0.8")).toBe("ko");
    expect(localeFromHeader("ko;q=0,en;q=0.1")).toBe("en");
    expect(localeFromHeader("ja-JP,ja;q=0.9")).toBe("en");
    expect(localeFromHeader("*")).toBe("en");
    expect(localeFromHeader(null)).toBe("ko");
  });
});

describe("dictionaries", () => {
  const shape = (value: unknown): unknown =>
    value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value).sort().map(([k, v]) => [k, shape(v)]))
      : typeof value;

  it("say the same things in both languages", () => {
    expect(shape(getI18nFor("en").t)).toEqual(shape(getI18nFor("ko").t));
  });
});

describe("formats", () => {
  const ko = getI18nFor("ko").fmt;
  const en = getI18nFor("en").fmt;
  const goal = (over: Partial<Goal>) => ({ kind: "day", repeatDays: 0, ...over }) as Goal;

  it("writes dates the way each language does", () => {
    expect(ko.full("2026-12-26")).toBe("12월 26일 토요일");
    expect(en.full("2026-12-26")).toBe("Saturday, December 26");
    expect(ko.day("2027-01-01", 2026)).toBe("2027년 1월 1일");
    expect(en.day("2026-01-01", 2026)).toBe("Jan 1");
    expect(ko.weekday(0)).toBe("일");
  });

  it("puts units where they belong", () => {
    expect(ko.fraction(9, 24, "권")).toBe("9 / 24권");
    expect(en.fraction(9, 24, "books")).toBe("9 / 24 books");
    expect(ko.amount(1000000, "원")).toBe("1,000,000원");
  });

  it("never rounds up to 100%", () => {
    expect(ko.percent(0.999)).toBe("99%");
    expect(ko.percent(0.29)).toBe("29%");
    expect(ko.percent(1)).toBe("100%");
  });

  it("names periods by kind", () => {
    const month = goal({ kind: "month", startDate: "2026-09-01", endDate: "2026-10-31" });
    expect(ko.period(month, 2026)).toBe("2026년 9월 – 2026년 10월");
    const habit = goal({ repeatDays: 0b0101010, startDate: "2026-12-01", endDate: "2026-12-31" });
    expect(ko.period(habit, 2026)).toBe("월, 수, 금, 12월 1일 – 12월 31일");
    expect(en.weekdays(0b0111110)).toBe("Weekdays");
  });
});
