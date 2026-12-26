"use client";

import Link from "next/link";
import { type KeyboardEvent, useLayoutEffect, useRef } from "react";
import { Icon } from "./icon";
import styles from "./tape.module.css";

export type TapeDay = {
  date: string;
  day: number;
  weekday: string;
  isSunday: boolean;
  month: string;
  /** Only the first of a month shows its name; on other days it is just read out. */
  isMonthStart: boolean;
  /** Read out after the day: what got done, and events. */
  details: string;
  /** 0–1: how much of the day's list got done. Null when nothing was planned. */
  done: number | null;
  events: string[];
};

type TapeProps = {
  days: TapeDay[];
  selected: string;
  today: string;
  words: { label: string; earlier: string; later: string };
};

/**
 * A tape measure of days, and the way to move between them. The line along
 * its lower edge is inked for what got done, so days finished in a row join
 * up into one unbroken line.
 */
export function Tape({ days, selected, today, words }: TapeProps) {
  const strip = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = strip.current;
    const cell = element?.querySelector<HTMLElement>('[aria-current="date"]');
    if (!element || !cell) return;
    const isCalm = !("ready" in element.dataset) || matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Until now the stylesheet held the chosen day in the middle; from here on the tape moves freely.
    element.dataset.ready = "";
    element.scrollTo({
      left: cell.offsetLeft - (element.clientWidth - cell.offsetWidth) / 2,
      behavior: isCalm ? "instant" : "smooth",
    });
  }, [selected]);

  const pull = (direction: 1 | -1) =>
    strip.current?.scrollBy({ left: direction * strip.current.clientWidth * 0.8, behavior: "smooth" });

  // One stop for the Tab key; the arrow keys move along the days.
  function moveFocus(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step || !strip.current) return;
    event.preventDefault();
    const links = [...strip.current.querySelectorAll("a")];
    links[links.indexOf(document.activeElement as HTMLAnchorElement) + step]?.focus();
  }

  return (
    <nav aria-label={words.label} className={styles.tape}>
      <button type="button" className={styles.pull} onClick={() => pull(-1)} aria-label={words.earlier}>
        <Icon name="chevron" />
      </button>
      <div ref={strip} className={styles.strip} onKeyDown={moveFocus}>
        {days.map((d) => (
          <Link
            key={d.date}
            href={d.date === today ? "/" : `/?date=${d.date}`}
            prefetch={false}
            scroll={false}
            className={styles.day}
            aria-current={d.date === selected ? "date" : undefined}
            tabIndex={d.date === selected ? 0 : -1}
            title={d.events.join(", ") || undefined}
            data-today={d.date === today || undefined}
            data-sunday={d.isSunday || undefined}
          >
            <span className={styles.face}>
              {d.events.length > 0 && <span className={styles.flag} />}
              <span className={styles.month}>
                <span className={d.isMonthStart ? undefined : "hidden-label"}>{d.month}</span>
              </span>{" "}
              <span className={styles.number}>{d.day}</span> <span className={styles.weekday}>{d.weekday}</span>
              <span className="hidden-label">, {d.details}</span>
            </span>
            {d.done !== null && (
              <span className={styles.line}>
                <span style={{ width: `${d.done * 100}%` }} />
              </span>
            )}
          </Link>
        ))}
      </div>
      <button type="button" className={styles.pull} onClick={() => pull(1)} aria-label={words.later}>
        <Icon name="chevron" />
      </button>
    </nav>
  );
}
