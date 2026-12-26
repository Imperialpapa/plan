import { EVERY_DAY, hasWeekday, yearOf } from "../dates";
import { type Goal, isRepeating } from "../plan";
import type { Locale } from "./config";

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
/** A week that starts on Sunday, to look up weekday names. */
const weekdayDate = (weekday: number) => new Date(Date.UTC(2026, 0, 4 + weekday));
const WEEKDAYS = 0b0111110;
const WEEKEND = 0b1000001;
/** People plan their week from Monday, so weekday lists start there. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

function createFormat(locale: Locale) {
  const make = (options: Intl.DateTimeFormatOptions) => {
    const f = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
    return (date: Date) => f.format(date);
  };
  const day = make({ month: locale === "ko" ? "long" : "short", day: "numeric" });
  const dayYear = make({ year: "numeric", month: locale === "ko" ? "long" : "short", day: "numeric" });
  const full = make({ month: "long", day: "numeric", weekday: "long" });
  const month = make({ month: "long" });
  const monthShort = make({ month: "short" });
  const monthYear = make({ year: "numeric", month: "long" });
  const weekdayShort = make({ weekday: "short" });
  const weekdayLong = make({ weekday: "long" });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const isKo = locale === "ko";

  const fmt = {
    /** 12월 26일 / Dec 26, with the year when it is not `currentYear`. */
    day: (date: string, currentYear?: number) =>
      (currentYear !== undefined && yearOf(date) !== currentYear ? dayYear : day)(utc(date)),
    /** 12월 26일 토요일 / Saturday, December 26 */
    full: (date: string) => full(utc(date)),
    /** `month` is 1–12. */
    month: (m: number) => month(new Date(Date.UTC(2026, m - 1, 1))),
    monthShort: (m: number) => monthShort(new Date(Date.UTC(2026, m - 1, 1))),
    monthYear: (date: string) => monthYear(utc(date)),
    year: (y: number) => (isKo ? `${y}년` : String(y)),
    weekday: (w: number) => weekdayShort(weekdayDate(w)),
    weekdayLong: (w: number) => weekdayLong(weekdayDate(w)),
    number: (n: number) => number.format(n),
    /** 24권 / 24 books */
    amount: (n: number, unit: string) => {
      if (!unit) return number.format(n);
      return isKo ? `${number.format(n)}${unit}` : `${number.format(n)} ${unit}`;
    },
    /** 9 / 24권 */
    fraction: (actual: number, total: number, unit: string) => `${number.format(actual)} / ${fmt.amount(total, unit)}`,
    /** Rounds down, so nothing shows 100% before it is finished. */
    percent: (ratio: number) => `${Math.floor(ratio * 100 + 1e-9)}%`,
    /** 매일, 평일, 월, 수, 금 */
    weekdays: (mask: number) => {
      if (mask === EVERY_DAY) return isKo ? "매일" : "Every day";
      if (mask === WEEKDAYS) return isKo ? "평일" : "Weekdays";
      if (mask === WEEKEND) return isKo ? "주말" : "Weekends";
      return WEEK_ORDER.filter((w) => hasWeekday(mask, w)).map(fmt.weekday).join(", ");
    },
    range: (from: string, to: string) =>
      yearOf(from) === yearOf(to)
        ? `${day(utc(from))} – ${day(utc(to))}`
        : `${dayYear(utc(from))} – ${dayYear(utc(to))}`,
    /** The period a goal covers, in the words that fit its kind. */
    period: (goal: Goal, currentYear: number): string => {
      const { kind, startDate, endDate } = goal;
      if (kind === "year") {
        const [a, b] = [yearOf(startDate), yearOf(endDate)];
        return a === b ? fmt.year(b) : `${fmt.year(a)} – ${fmt.year(b)}`;
      }
      if (kind === "month") {
        if (startDate.slice(0, 7) === endDate.slice(0, 7)) return fmt.monthYear(endDate);
        return `${fmt.monthYear(startDate)} – ${fmt.monthYear(endDate)}`;
      }
      if (isRepeating(goal)) return `${fmt.weekdays(goal.repeatDays)}, ${fmt.range(startDate, endDate)}`;
      return fmt.day(endDate, currentYear);
    },
    /** First label of a month on the date tape: 1월 / Jan */
  };
  return fmt;
}

export type Format = ReturnType<typeof createFormat>;

const formats: Partial<Record<Locale, Format>> = {};
export const getFormat = (locale: Locale): Format => (formats[locale] ??= createFormat(locale));
