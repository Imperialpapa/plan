import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionButton } from "@/components/action-button";
import { DeleteGoal } from "@/components/delete-goal";
import { GoalMissing } from "@/components/goal-missing";
import { GoalRow } from "@/components/goal-row";
import { GoalRuler } from "@/components/goal-ruler";
import { getStatus } from "@/components/goal-status";
import { LogForm } from "@/components/log-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { carryOverAction, setClosedAction, setDoneAction, setLogAction } from "@/lib/actions";
import { minDate, yearOf } from "@/lib/dates";
import { getI18n } from "@/lib/i18n/server";
import { getProgress, isRepeating, overallRate } from "@/lib/plan";
import { getPlan, getToday } from "@/lib/session";
import styles from "./goal.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.nav.plans };
}

export default function GoalPage({ params }: PageProps<"/[lang]/plans/[id]">) {
  return (
    <div className="wrap narrow page">
      <Suspense fallback={<PageSkeleton />}>
        <GoalDetail params={params} />
      </Suspense>
    </div>
  );
}

async function GoalDetail({ params }: Pick<PageProps<"/[lang]/plans/[id]">, "params">) {
  const [i18n, plan, today, { id }] = await Promise.all([getI18n(), getPlan(), getToday(), params]);
  const entry = plan.byId.get(id);
  if (!entry) return <GoalMissing />;

  const { t, fmt } = i18n;
  const { goal, parent, children } = entry;
  const year = yearOf(today);
  const progress = getProgress(entry, today);
  const status = getStatus(i18n, entry, progress, today);
  const repeats = isRepeating(goal);
  const isCount = goal.metric === "count";
  const isOpen = !goal.closedOn;
  const kept = overallRate(entry, today);
  const logs = [...entry.logs].sort(([a], [b]) => (a < b ? 1 : -1));
  const canHaveSteps = goal.kind !== "day";

  const figure = repeats
    ? isCount && t.goal.perDay(fmt.amount(goal.target ?? 0, goal.unit))
    : isCount
      ? fmt.fraction(progress.actual, progress.total, goal.unit)
      : goal.metric === "children" && progress.total > 0
        ? fmt.percent(progress.ratio)
        : goal.kind === "event" && t.dDay(progress.daysLeft);

  return (
    <article className={styles.goal}>
      <header className={styles.head}>
        {parent && (
          <p>
            <span className="soft">{t.goal.parent}</span>{" "}
            <Link href={`/plans/${parent.goal.id}`}>{parent.goal.title}</Link>
          </p>
        )}
        <h1>{goal.title}</h1>
        <p className="soft">
          {t.kind[goal.kind]}, {fmt.period(goal, year)}
        </p>
      </header>

      <section className={styles.progress}>
        {figure && <p className={styles.figure}>{figure}</p>}
        {!(repeats && progress.pace === "ended") && (
          <GoalRuler i18n={i18n} entry={entry} progress={progress} today={today} />
        )}
        <p className={styles.status} data-tone={status.tone}>
          <strong>{status.text}</strong>
          {status.advice && <span>{status.advice}</span>}
          {repeats && kept.scheduled > 0 && <span>{t.goal.kept(kept.done, kept.scheduled)}</span>}
        </p>
        <div className={styles.actions}>
          {isOpen && progress.pace === "overdue" && goal.kind !== "event" && (
            <ActionButton action={carryOverAction.bind(null, id)} className="button primary">
              {{ day: t.attention.doToday, month: t.attention.toThisMonth, year: t.attention.toThisYear }[goal.kind]}
            </ActionButton>
          )}
          {isOpen && goal.metric === "check" && !repeats && (
            <ActionButton
              action={setDoneAction.bind(null, id, !progress.done)}
              className={progress.done || (goal.kind === "event" && progress.daysLeft > 0) ? "button" : "button primary"}
            >
              {progress.done ? t.goal.markUndone : t.goal.markDone}
            </ActionButton>
          )}
          {isOpen && isCount && !repeats && (
            <LogForm
              goalId={id}
              title={goal.title}
              unit={goal.unit}
              today={today}
              from={minDate(goal.startDate, today)}
            />
          )}
        </div>
      </section>

      {goal.note && (
        <section>
          <h2>{t.goal.note}</h2>
          <p className={styles.note}>{goal.note}</p>
        </section>
      )}

      {canHaveSteps && (
        <section>
          <div className={styles.sectionHead}>
            <h2>{t.goal.steps}</h2>
            {isOpen && (
              <Link href={`/plans/new?parent=${id}`} className="button compact">
                {t.goal.addStep}
              </Link>
            )}
          </div>
          {children.length > 0 ? (
            <ul>
              {children.map((child) => (
                <GoalRow
                  key={child.goal.id}
                  i18n={i18n}
                  entry={child}
                  today={today}
                  note={fmt.period(child.goal, year)}
                />
              ))}
            </ul>
          ) : (
            <p className="soft">{t.goal.noSteps}</p>
          )}
        </section>
      )}

      {(isCount || repeats) && (
        <section>
          <h2>{t.log.title}</h2>
          {logs.length > 0 ? (
            <ul className={styles.logs}>
              {logs.map(([date, amount]) => {
                const day = fmt.day(date, year);
                return (
                  <li key={date}>
                    <Link href={`/?date=${date}`}>{day}</Link>
                    <span>{isCount ? fmt.amount(amount, goal.unit) : t.attention.didIt}</span>
                    <ActionButton action={setLogAction.bind(null, id, date, 0)} className={styles.removeLog}>
                      <span aria-hidden="true">×</span>
                      <span className="hidden-label">{t.log.remove(day)}</span>
                    </ActionButton>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="soft">{t.log.empty}</p>
          )}
        </section>
      )}

      <footer className={styles.manage}>
        <Link href={`/plans/${id}/edit`} className="button compact">
          {t.goal.edit}
        </Link>
        {isOpen && !progress.done && progress.pace !== "ended" && (
          <ActionButton action={setClosedAction.bind(null, id, true)}>{t.goal.wrapUp}</ActionButton>
        )}
        {!isOpen && <ActionButton action={setClosedAction.bind(null, id, false)}>{t.goal.reopen}</ActionButton>}
        <DeleteGoal goalId={id} />
        {isOpen && !progress.done && progress.pace !== "ended" && (
          <p className={`soft small ${styles.hint}`}>{t.goal.wrapUpHint}</p>
        )}
      </footer>
    </article>
  );
}
