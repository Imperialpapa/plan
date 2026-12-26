"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { AttentionList } from "@/components/attention-list";
import { DayTask, type DayTaskData } from "@/components/day-task";
import { EventList } from "@/components/event-list";
import { GoalRow } from "@/components/goal-row";
import { InPageLink } from "@/components/in-page-link";
import { LogForm } from "@/components/log-form";
import { Notes, SafariHint } from "@/components/notes";
import { QuickAdd } from "@/components/quick-add";
import { Samples } from "@/components/samples";
import { Tape, type TapeDay } from "@/components/tape";
import { addDays, dayOf, diffDays, isDate, maxDate, minDate, monthOf, weekdayOf, yearOf } from "@/lib/dates";
import { isDecember } from "@/lib/defaults";
import { setDone } from "@/lib/device/actions";
import { useToday } from "@/lib/device/today";
import { useDevice, useHereOnly, usePlan } from "@/lib/device/use-device";
import type { I18n } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import {
  dayStats,
  type Entry,
  getAttention,
  getProgress,
  isOnDay,
  isRepeating,
  type Plan,
  sumLogs,
} from "@/lib/plan";
import styles from "./today.module.css";

export function Today() {
  const i18n = useI18n();
  const plan = usePlan();
  const today = useToday();
  const isHereOnly = useHereOnly();
  const date = useSearchParams().get("date");
  const { t, fmt } = i18n;
  const selected = isDate(date) ? date : today;
  const isToday = selected === today;

  const tasks = plan.entries.filter((e) => isOnDay(e.goal, selected)).map((e) => {
    const task = toDayTask(i18n, e, selected, today);
    return isHereOnly(task.id) ? { ...task, note: [task.note, t.reach.here].filter(Boolean).join(", ") } : task;
  });
  const [stat] = dayStats(plan, selected, selected);
  const attention = isToday ? getAttention(plan, today) : [];
  const isNew = plan.entries.length === 0;

  return (
    <>
      <Tape
        days={getTapeDays(i18n, plan, selected, today)}
        selected={selected}
        today={today}
        words={{ label: t.today.tape, earlier: t.today.earlier, later: t.today.later }}
      />
      <div className={`wrap ${styles.page}`}>
        <div className={styles.dayColumn}>
          <Notes />
          <header className={styles.title}>
            <h1>{fmt.full(selected)}</h1>
            {!isToday && <InPageLink href="/">{t.today.backToToday}</InPageLink>}
          </header>

          <section aria-labelledby="day">
            <div className={styles.listHead}>
              <h2 id="day">
                {isToday ? t.today.listToday : selected < today ? t.today.listPast : t.today.listFuture}
              </h2>
              {stat.planned > 0 && (
                <p className={stat.done === stat.planned ? styles.allDone : "soft"}>
                  {stat.done === stat.planned ? t.today.allDone : t.today.tally(stat.done, stat.planned)}
                </p>
              )}
            </div>
            {tasks.length > 0 ? (
              <ul className={styles.tasks}>
                {tasks.map((task) => (
                  <DayTask key={`${task.id} ${task.date}`} task={task} />
                ))}
              </ul>
            ) : (
              <p className={`soft ${styles.empty}`}>
                {isToday ? t.today.emptyToday : selected < today ? t.today.emptyPast : t.today.emptyFuture}
              </p>
            )}
            <QuickAdd key={selected} date={selected} />
            <p className={styles.more}>
              <Link href={`/plans/new?kind=day&date=${selected}`}>{t.today.quickAddMore}</Link>
            </p>
          </section>

          <AttentionList i18n={i18n} items={attention} today={today} />
        </div>

        <div className={styles.planColumn}>
          {isNew ? (
            <Welcome isDecember={isDecember(today)} />
          ) : (
            <CurrentGoals
              i18n={i18n}
              plan={plan}
              today={today}
              attention={new Set(attention.map((a) => a.entry))}
            />
          )}
          <SafariHint />
          {isNew && <Samples />}
        </div>
      </div>
    </>
  );
}

/** The first thing a newcomer sees. Also the way in for people who already have plans on another device. */
function Welcome({ isDecember }: { isDecember: boolean }) {
  const { t } = useI18n();
  const { share } = useDevice();
  return (
    <section className={styles.welcome}>
      <h2>{t.today.welcomeTitle}</h2>
      <p>{t.today.welcome}</p>
      <Link href="/plans/new?kind=year" className="button primary">
        {isDecember ? t.today.addNextYearGoal : t.today.addYearGoal}
      </Link>
      {!share && (
        <p className="soft">
          {t.notes.hereOnly} <Link href="/signup">{t.notes.share}</Link>
        </p>
      )}
    </section>
  );
}

type CurrentGoalsProps = { i18n: I18n; plan: Plan; today: string; attention: Set<Entry> };

/** Events to come, then the goals of this month and this year. */
function CurrentGoals({ i18n, plan, today, attention }: CurrentGoalsProps) {
  const { t, fmt } = i18n;
  const year = yearOf(today);
  const events = plan.entries.filter(({ goal }) => goal.kind === "event" && !goal.closedOn && goal.endDate >= today);
  const running = (kind: "month" | "year") =>
    plan.entries.filter(
      ({ goal }) => goal.kind === kind && !goal.closedOn && goal.startDate <= today && goal.endDate >= today,
    );

  const goalSection = (id: string, title: string, entries: Entry[], empty: string, add: string, href: string) => (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {entries.length > 0 ? (
        <ul>
          {entries.map((entry) => (
            <GoalRow
              key={entry.goal.id}
              i18n={i18n}
              entry={entry}
              today={today}
              note={entry.parent?.goal.title}
              isBrief={entry.goal.startDate > today}
              // Goals that need attention have their buttons there.
              actions={!attention.has(entry) && <GoalAction i18n={i18n} entry={entry} today={today} />}
            />
          ))}
        </ul>
      ) : (
        <p className={styles.nudge}>
          <span className="soft">{empty}</span> <Link href={href}>{add}</Link>
        </p>
      )}
    </section>
  );

  return (
    <>
      <section aria-labelledby="events">
        <h2 id="events">{t.today.events}</h2>
        {events.length > 0 ? (
          <EventList i18n={i18n} events={events} today={today} />
        ) : (
          <p className={styles.nudge}>
            <span className="soft">{t.today.noEvents}</span>{" "}
            <Link href="/plans/new?kind=event">{t.today.addEvent}</Link>
          </p>
        )}
      </section>
      {goalSection(
        "month",
        t.today.monthGoals(fmt.month(monthOf(today))),
        running("month"),
        t.today.noMonthGoals,
        t.today.addMonthGoal,
        "/plans/new?kind=month",
      )}
      {goalSection(
        "year",
        t.today.yearGoals(year),
        running("year"),
        t.today.noYearGoals,
        t.today.addYearGoal,
        `/plans/new?kind=year&date=${today}`,
      )}
      {isDecember(today) &&
        goalSection(
          "next-year",
          t.today.yearGoals(year + 1),
          plan.entries.filter(({ goal }) => goal.kind === "year" && yearOf(goal.startDate) === year + 1),
          t.today.noNextYearGoals,
          t.today.addNextYearGoal,
          "/plans/new?kind=year",
        )}
    </>
  );
}

function GoalAction({ i18n: { t }, entry, today }: { i18n: I18n; entry: Entry; today: string }) {
  const { goal } = entry;
  if (goal.startDate > today || getProgress(entry, today).done || goal.metric === "children") return null;
  if (goal.metric === "count") return <LogForm goalId={goal.id} title={goal.title} unit={goal.unit} today={today} />;
  return <ActionButton action={() => setDone(goal.id, true)}>{t.goal.markDone}</ActionButton>;
}

function toDayTask({ t, fmt }: I18n, entry: Entry, selected: string, today: string): DayTaskData {
  const { goal } = entry;
  const repeats = isRepeating(goal);
  const date = repeats ? selected : minDate(selected, today);
  const logged = entry.logs.get(date) ?? 0;
  const isCount = goal.metric === "count";
  const putOff = repeats ? 0 : diffDays(goal.startDate, goal.endDate);

  // A tick made on another day still counts as this task's tick.
  const elsewhere = repeats ? 0 : Math.round((sumLogs(entry) - logged) * 100) / 100;
  const note = [
    entry.parent?.goal.title,
    repeats ? fmt.weekdays(goal.repeatDays) : putOff > 0 ? t.today.postponed(putOff) : undefined,
  ].filter(Boolean);

  return {
    id: goal.id,
    title: goal.title,
    note: note.join(", "),
    date,
    target: isCount ? goal.target : null,
    unit: goal.unit,
    amount: isCount ? logged : logged + elsewhere,
    before: isCount ? elsewhere : 0,
    canLog: !repeats || selected <= today,
  };
}

function getTapeDays({ t, fmt }: I18n, plan: Plan, selected: string, today: string): TapeDay[] {
  // The range only moves once the chosen day nears its edge, so the tape doesn't jump.
  const from = minDate(addDays(today, -60), addDays(selected, -30));
  const to = maxDate(addDays(today, 60), addDays(selected, 30));
  const events = new Map<string, string[]>();
  for (const { goal } of plan.entries) {
    if (goal.kind !== "event" || goal.closedOn) continue;
    events.set(goal.endDate, [...(events.get(goal.endDate) ?? []), goal.title]);
  }
  return dayStats(plan, from, to).map(({ date, planned, done }) => {
    const names = events.get(date) ?? [];
    const isMonthStart = dayOf(date) === 1;
    return {
      date,
      day: dayOf(date),
      weekday: fmt.weekday(weekdayOf(date)),
      isSunday: weekdayOf(date) === 0,
      month: isMonthStart ? fmt.monthShort(monthOf(date)) : fmt.month(monthOf(date)),
      isMonthStart,
      details: [t.today.dayStat(done, planned), ...names].join(", "),
      done: planned ? done / planned : null,
      events: names,
    };
  });
}
