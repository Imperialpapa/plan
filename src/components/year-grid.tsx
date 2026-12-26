"use client";

import Link from "next/link";
import { type CSSProperties, type KeyboardEvent, useMemo, useRef, useState } from "react";
import { addDays, isDate, monthOf } from "@/lib/dates";
import { useI18n } from "@/lib/i18n/client";
import { type DayStat, getRate } from "@/lib/plan";
import styles from "./year-grid.module.css";

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const at = (day: number) => ({ "--day": day }) as CSSProperties;

/** 0 none, 1 under half, 2 half or more, 3 all. Nothing for days to come or without a plan. */
function getLevel({ date, planned, done }: DayStat, today: string) {
  if (!planned || date > today) return undefined;
  if (!done) return 0;
  if (done === planned) return 3;
  return done / planned < 0.5 ? 1 : 2;
}

/** The same day in another month, or null when that month is shorter or in another year. */
function inMonth(date: string, month: number) {
  const other = `${date.slice(0, 5)}${String(month).padStart(2, "0")}${date.slice(7)}`;
  return month >= 1 && month <= 12 && isDate(other) ? other : null;
}

type YearGridProps = {
  /** One for every day of the year. */
  stats: DayStat[];
  today: string;
  /** Names the table. */
  title: string;
};

/**
 * Every day of a year, shaded by how much of its list got done. It is a table
 * with a row per month. On narrow screens it is drawn on its side, months
 * across and days down, so each square stays big enough for a finger.
 */
export function YearGrid({ stats, today, title }: YearGridProps) {
  const { t, fmt } = useI18n();
  const grid = useRef<HTMLTableElement>(null);
  const [shown, setShown] = useState<DayStat | null>(null);

  // One stop for the Tab key; the arrow keys move by a day or a month.
  function moveFocus(event: KeyboardEvent) {
    const date = (event.target as HTMLElement).dataset.date;
    if (!date) return;
    const next = {
      ArrowLeft: addDays(date, -1),
      ArrowRight: addDays(date, 1),
      ArrowUp: inMonth(date, monthOf(date) - 1),
      ArrowDown: inMonth(date, monthOf(date) + 1),
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    grid.current?.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus();
  }

  // Kept as is while only the line above it changes.
  const months = useMemo(() => {
    const firstStop = stats.some((s) => s.date === today) ? today : stats[0].date;
    return MONTHS.map((month) => {
      const days = stats.filter((s) => monthOf(s.date) === month);
      const rate = getRate(days, today);
      return (
        <tr key={month} role="row" style={{ "--month": month } as CSSProperties}>
          <th role="rowheader" scope="row" className={styles.name} style={at(0)}>
            {fmt.monthShort(month)}
          </th>
          {DAYS.map((day) => {
            const stat = days[day - 1];
            return (
              <td key={day} role="cell" className={styles.cell} style={at(day)}>
                {stat && (
                  <Link
                    href={stat.date === today ? "/" : `/?date=${stat.date}`}
                    prefetch={false}
                    className={styles.day}
                    data-date={stat.date}
                    data-level={getLevel(stat, today)}
                    data-today={stat.date === today || undefined}
                    tabIndex={stat.date === firstStop ? 0 : -1}
                    aria-label={`${fmt.day(stat.date)}, ${t.today.dayStat(stat.done, stat.planned)}`}
                    onPointerEnter={() => setShown(stat)}
                    onFocus={() => setShown(stat)}
                  />
                )}
              </td>
            );
          })}
          <td role="cell" className={styles.rate} style={at(32)}>
            {rate !== null && (
              <>
                {fmt.percent(rate).slice(0, -1)}
                <span className={styles.unit}>%</span>
              </>
            )}
          </td>
        </tr>
      );
    });
  }, [stats, today, t, fmt]);

  return (
    <div className={styles.wrap}>
      <p className={styles.readout}>
        {shown
          ? t.review.readout(fmt.full(shown.date), t.today.dayStat(shown.done, shown.planned))
          : t.review.gridHint}
      </p>
      <table ref={grid} role="table" aria-label={title} className={styles.grid} onKeyDown={moveFocus}>
        <thead role="rowgroup">
          <tr role="row" style={{ "--month": 0 } as CSSProperties}>
            <td role="cell" className={styles.name} style={at(0)} />
            {DAYS.map((day) => (
              <th key={day} role="columnheader" scope="col" className={styles.name} style={at(day)}>
                {day}
              </th>
            ))}
            <th role="columnheader" scope="col" className={styles.rate} style={at(32)}>
              {t.review.rate}
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">{months}</tbody>
      </table>
      <div className={styles.legend}>
        <span>
          {t.review.legendNone}
          {[0, 1, 2, 3].map((level) => (
            <i key={level} className={styles.day} data-level={level} />
          ))}
          {t.review.legendAll}
        </span>
        <span>
          <i className={styles.day} />
          {t.review.legendEmpty}
        </span>
      </div>
    </div>
  );
}
