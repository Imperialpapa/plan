/** What a new goal starts out as, before the person changes anything. */
import { diffDays, monthOf, yearEnd, yearOf } from "./dates";
import type { Kind } from "./plan";

export const isDecember = (today: string) => monthOf(today) === 12;

/** In December people plan the next year. */
export const yearToPlan = (today: string) => yearOf(today) + (isDecember(today) ? 1 : 0);

/** The usual size of a step: a year is reached by months, everything else by days. */
export const stepKind = (parent: Kind): Kind => (parent === "year" ? "month" : "day");

/**
 * A goal made partway through its year or month starts that day. Measured
 * from the first, it would be late the moment it was made.
 */
export const startWithin = (start: string, end: string, today: string) =>
  start < today && today <= end ? today : start;

/** Habits run on: to the end of the year, or of the next one when this one is nearly over. */
export function habitEnd(from: string): string {
  const end = yearEnd(yearOf(from));
  return diffDays(from, end) >= 90 ? end : yearEnd(yearOf(from) + 1);
}
