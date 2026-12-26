import type { Metadata } from "next";
import Link from "next/link";
import { type CSSProperties, Suspense } from "react";
import { GoalRow } from "@/components/goal-row";
import { PageSkeleton } from "@/components/page-skeleton";
import { YearSwitch } from "@/components/year-switch";
import { dayOf, minDate, monthEnd, monthOf, monthStart, readYear, yearEnd, yearOf, yearStart } from "@/lib/dates";
import type { I18n } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n/server";
import { dayStats, type Entry, isRepeating, type Plan } from "@/lib/plan";
import { getPlan, getToday } from "@/lib/session";
import styles from "./plans.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.nav.plans };
}

export default function PlansPage({ searchParams }: PageProps<"/[lang]/plans">) {
  return (
    <div className="wrap page">
      <Suspense fallback={<PageSkeleton />}>
        <Plans searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

const isRunning = ({ goal }: Entry, today: string) =>
  !goal.closedOn && goal.startDate <= today && goal.endDate >= today;

async function Plans({ searchParams }: Pick<PageProps<"/[lang]/plans">, "searchParams">) {
  const [i18n, plan, today, query] = await Promise.all([getI18n(), getPlan(), getToday(), searchParams]);
  const { t, fmt } = i18n;
  const thisYear = yearOf(today);
  const year = readYear(query.year) ?? thisYear;

  const inYear = ({ goal }: Entry) => goal.startDate <= yearEnd(year) && goal.endDate >= yearStart(year);
  const yearGoals = plan.entries.filter((e) => e.goal.kind === "year" && inYear(e));
  const habits = plan.entries
    .filter((e) => isRepeating(e.goal) && inYear(e))
    .sort((a, b) => Number(isRunning(b, today)) - Number(isRunning(a, today)));

  const showMonths = (months: number[]) => (
    <ol>
      {months.map((month) => (
        <Month key={month} i18n={i18n} plan={plan} year={year} month={month} today={today} />
      ))}
    </ol>
  );
  const past = MONTHS.filter((month) => monthEnd(year, month) < today);

  return (
    <>
      <header className={styles.title}>
        <h1>{t.plans.title(year)}</h1>
        <YearSwitch i18n={i18n} path="/plans" year={year} thisYear={thisYear} />
      </header>
      <div className={styles.columns}>
        <section aria-labelledby="year-goals" className={styles.yearGoals}>
          <div className="section-head">
            <h2 id="year-goals">{t.plans.yearGoals}</h2>
            <Link href={`/plans/new?kind=year&date=${yearStart(year)}`}>{t.plans.addYearGoal}</Link>
          </div>
          {yearGoals.length > 0 ? (
            <ul>
              {yearGoals.map((entry) => (
                <GoalRow
                  key={entry.goal.id}
                  i18n={i18n}
                  entry={entry}
                  today={today}
                  isBrief={!isRunning(entry, today)}
                />
              ))}
            </ul>
          ) : (
            <p className={`soft ${styles.empty}`}>{t.plans.noYearGoals}</p>
          )}
        </section>

        <section aria-labelledby="months" className={styles.months}>
          <h2 id="months" className="hidden-label">
            {t.plans.months}
          </h2>
          {/* This year opens at the month that is running. */}
          {year === thisYear && past.length > 0 && (
            <details className={styles.past}>
              <summary>{t.plans.pastMonths(past.length)}</summary>
              {showMonths(past)}
            </details>
          )}
          {showMonths(year === thisYear ? MONTHS.slice(past.length) : MONTHS)}
        </section>

        <section aria-labelledby="habits" className={styles.habits}>
          <div className="section-head">
            <h2 id="habits">{t.plans.habits}</h2>
            <Link href="/plans/new?kind=day&repeat=1">{t.plans.addHabit}</Link>
          </div>
          {habits.length > 0 ? (
            <ul>
              {habits.map((entry) => (
                <GoalRow
                  key={entry.goal.id}
                  i18n={i18n}
                  entry={entry}
                  today={today}
                  note={fmt.period(entry.goal, thisYear)}
                  isBrief={!isRunning(entry, today)}
                />
              ))}
            </ul>
          ) : (
            <p className={`soft ${styles.empty}`}>{t.plans.noHabits}</p>
          )}
        </section>
      </div>
    </>
  );
}

type MonthProps = { i18n: I18n; plan: Plan; year: number; month: number; today: string };

/** One stretch of the year's tape, with what belongs to that month beside it. */
function Month({ i18n, plan, year, month, today }: MonthProps) {
  const { t, fmt } = i18n;
  const start = monthStart(year, month);
  const end = monthEnd(year, month);
  const isNow = start <= today && today <= end;

  // A goal that was carried over shows once, in the month it now ends in.
  const endingHere = plan.entries.filter(({ goal }) => goal.endDate >= start && goal.endDate <= end);
  const goals = endingHere.filter(({ goal }) => goal.kind === "month");
  const events = endingHere.filter(({ goal }) => goal.kind === "event");

  const days = start <= today ? dayStats(plan, start, minDate(end, today)) : [];
  const planned = days.reduce((sum, d) => sum + d.planned, 0);
  const done = days.reduce((sum, d) => sum + d.done, 0);

  const getNote = ({ goal, parent }: Entry) => {
    if (goal.kind === "event") return fmt.day(goal.endDate, year);
    if (goal.startDate >= start) return parent?.goal.title;
    const from = yearOf(goal.startDate) === year ? fmt.month(monthOf(goal.startDate)) : fmt.monthYear(goal.startDate);
    return t.plans.carriedFrom(from);
  };

  return (
    <li
      className={styles.month}
      data-now={isNow || undefined}
      style={isNow ? ({ "--now": (dayOf(today) - 0.5) / dayOf(end) } as CSSProperties) : undefined}
    >
      <h3 className={styles.mark}>{fmt.monthShort(month)}</h3>
      <div className={styles.monthBody}>
        {goals.length + events.length > 0 && (
          <ul>
            {[...goals, ...events].map((entry) => (
              <GoalRow
                key={entry.goal.id}
                i18n={i18n}
                entry={entry}
                today={today}
                note={getNote(entry)}
                isBrief={!isNow || !isRunning(entry, today)}
              />
            ))}
          </ul>
        )}
        <div className={styles.monthFoot}>
          <p className="soft small">{planned > 0 && t.plans.dayTally(done, planned)}</p>
          {end >= today && (
            <Link
              href={`/plans/new?kind=month&date=${start}`}
              className={styles.add}
              aria-label={t.plans.addToMonth(fmt.month(month))}
            >
              {t.plans.addShort}
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}
