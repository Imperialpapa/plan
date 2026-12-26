/**
 * Calendar dates are plain "YYYY-MM-DD" strings everywhere in the app.
 * A goal belongs to a day on the person's calendar, not to an instant, so no
 * time zone may ever shift it. Time zones matter in one place: `todayIn`.
 */

const DAY_MS = 86_400_000;

const toMs = (date: string) => Date.parse(`${date}T00:00:00Z`);
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** True for a real calendar date in the range the app supports (2000–2100). */
export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = toMs(value);
  if (Number.isNaN(ms) || fromMs(ms) !== value) return false;
  const year = yearOf(value);
  return year >= 2000 && year <= 2100;
}

/** Reads a year from an address, or null when it is not one the app supports. */
export function readYear(value: unknown): number | null {
  const year = typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null;
}

export const yearOf = (date: string) => Number(date.slice(0, 4));
/** 1–12 */
export const monthOf = (date: string) => Number(date.slice(5, 7));
export const dayOf = (date: string) => Number(date.slice(8, 10));

export const addDays = (date: string, days: number) => fromMs(toMs(date) + days * DAY_MS);
/** Days from `from` to `to`; negative when `to` is earlier. */
export const diffDays = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY_MS);
/** 0 = Sunday … 6 = Saturday */
export const weekdayOf = (date: string) => new Date(toMs(date)).getUTCDay();

const pad = (n: number) => String(n).padStart(2, "0");

export const monthStart = (year: number, month: number) => `${year}-${pad(month)}-01`;
export const monthEnd = (year: number, month: number) =>
  fromMs(Date.UTC(year, month, 0));
export const yearStart = (year: number) => `${year}-01-01`;
export const yearEnd = (year: number) => `${year}-12-31`;

export const minDate = (a: string, b: string) => (a < b ? a : b);
export const maxDate = (a: string, b: string) => (a > b ? a : b);

export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (let ms = toMs(from), end = toMs(to); ms <= end; ms += DAY_MS) days.push(fromMs(ms));
  return days;
}

/** Weekdays are stored as a bitmask: bit 0 = Sunday … bit 6 = Saturday. */
export const EVERY_DAY = 0b1111111;
export const hasWeekday = (mask: number, weekday: number) => (mask & (1 << weekday)) !== 0;

/** How many days between `from` and `to` (inclusive) fall on the masked weekdays. */
export function countWeekdays(from: string, to: string, mask: number): number {
  const total = diffDays(from, to) + 1;
  if (total <= 0) return 0;
  const perWeek = [0, 1, 2, 3, 4, 5, 6].filter((d) => hasWeekday(mask, d)).length;
  let count = Math.floor(total / 7) * perWeek;
  const first = weekdayOf(from);
  for (let i = 0; i < total % 7; i++) if (hasWeekday(mask, (first + i) % 7)) count++;
  return count;
}

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The calendar date it is right now in `timeZone`. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
