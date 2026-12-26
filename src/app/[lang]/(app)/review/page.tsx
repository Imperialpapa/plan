import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { YearGrid } from "@/components/year-grid";
import { YearSwitch } from "@/components/year-switch";
import { addDays, monthOf, monthStart, readYear, yearEnd, yearOf, yearStart } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import { dayStats, getProgress, getRate, getStreaks, isRepeating, overallRate, recentRate, type Tally } from "@/lib/plan";
import { getPlan, getToday } from "@/lib/session";
import styles from "./review.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.review.title };
}

export default async function ReviewPage({ searchParams }: PageProps<"/[lang]/review">) {
  const { t } = await getI18n();
  return (
    <div className="wrap page">
      <h1 style={{ marginBottom: 28 }}>{t.review.title}</h1>
      <Suspense fallback={<PageSkeleton />}>
        <Review searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const firstOfMonth = (date: string) => monthStart(yearOf(date), monthOf(date));

async function Review({ searchParams }: Pick<PageProps<"/[lang]/review">, "searchParams">) {
  const [i18n, plan, today, query] = await Promise.all([getI18n(), getPlan(), getToday(), searchParams]);
  const { t, fmt } = i18n;
  const thisYear = yearOf(today);
  const year = readYear(query.year) ?? thisYear;

  const streaks = getStreaks(plan, today);
  const lastMonthEnd = addDays(firstOfMonth(today), -1);
  const thisMonth = getRate(dayStats(plan, firstOfMonth(today), today), today);
  const lastMonth = getRate(dayStats(plan, firstOfMonth(lastMonthEnd), lastMonthEnd), today);

  const achieved = plan.entries
    // Ticked-off tasks are already in the grid; this list is for the bigger goals.
    .filter(({ goal }) => goal.kind !== "day")
    .flatMap(({ goal, ...entry }) => {
      const { doneOn } = getProgress({ goal, ...entry }, today);
      return doneOn && yearOf(doneOn) === year ? [{ goal, doneOn }] : [];
    })
    .sort((a, b) => (a.doneOn < b.doneOn ? 1 : -1));
  const habits = plan.entries.filter(
    ({ goal }) => isRepeating(goal) && goal.startDate <= yearEnd(year) && goal.endDate >= yearStart(year),
  );
  const share = ({ done, scheduled }: Tally) => (scheduled ? fmt.percent(done / scheduled) : t.review.noRate);

  return (
    <div className={styles.page}>
      <dl className={styles.figures}>
        <div>
          <dt>{t.review.streak}</dt>
          <dd className={styles.figure}>{t.review.days(streaks.current)}</dd>
          <dd className="soft">
            {streaks.current > 0 ? t.review.bestStreak(streaks.best) : t.review.noStreak}
          </dd>
        </div>
        <div>
          <dt>{t.review.thisMonth}</dt>
          <dd className={styles.figure}>{thisMonth === null ? t.review.noRate : fmt.percent(thisMonth)}</dd>
          <dd className="soft">
            {lastMonth === null ? t.review.noLastMonth : t.review.lastMonth(fmt.percent(lastMonth))}
          </dd>
        </div>
      </dl>

      <section aria-labelledby="grid">
        <div className={`section-head ${styles.yearHead}`}>
          <h2 id="grid">{t.review.grid(year)}</h2>
          <YearSwitch i18n={i18n} path="/review" year={year} thisYear={thisYear} />
        </div>
        <YearGrid
          key={year}
          stats={dayStats(plan, yearStart(year), yearEnd(year))}
          today={today}
          title={t.review.grid(year)}
        />
      </section>

      <div className={styles.columns}>
        <section aria-labelledby="achieved">
          <div className="section-head">
            <h2 id="achieved">{t.review.achieved}</h2>
          </div>
          {achieved.length > 0 ? (
            <ul>
              {achieved.map(({ goal, doneOn }) => (
                <li key={goal.id} className={styles.achieved}>
                  <Link href={`/plans/${goal.id}`}>{goal.title}</Link>
                  <span className="soft small">{fmt.day(doneOn, thisYear)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`soft ${styles.empty}`}>{t.review.noAchieved}</p>
          )}
        </section>

        {habits.length > 0 && (
          <section aria-labelledby="habits">
            <div className="section-head">
              <h2 id="habits">{t.review.habits}</h2>
            </div>
            <table className={styles.habits}>
              <thead>
                <tr>
                  <th scope="col">{t.review.habitName}</th>
                  <th scope="col">{t.review.habitRecent}</th>
                  <th scope="col">{t.review.habitTotal}</th>
                </tr>
              </thead>
              <tbody>
                {habits.map((entry) => (
                  <tr key={entry.goal.id}>
                    <th scope="row">
                      <Link href={`/plans/${entry.goal.id}`}>{entry.goal.title}</Link>
                    </th>
                    <td>{share(recentRate(entry, today))}</td>
                    <td>{share(overallRate(entry, today))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </div>
  );
}
