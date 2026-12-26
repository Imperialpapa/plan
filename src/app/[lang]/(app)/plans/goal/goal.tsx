"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { Confirm } from "@/components/confirm";
import { GoalMissing } from "@/components/goal-missing";
import { GoalRow } from "@/components/goal-row";
import { GoalRuler } from "@/components/goal-ruler";
import { getStatus } from "@/components/goal-status";
import { LogForm } from "@/components/log-form";
import { minDate, yearOf } from "@/lib/dates";
import { carryOver, deleteGoal, setClosed, setDone, setLog } from "@/lib/device/actions";
import { useToday } from "@/lib/device/today";
import { useHereOnly, usePlan } from "@/lib/device/use-device";
import { useI18n } from "@/lib/i18n/client";
import { editPath, goalPath } from "@/lib/paths";
import { type Entry, getProgress, isRepeating, overallRate } from "@/lib/plan";
import styles from "./goal.module.css";

export function GoalDetail() {
  const id = useSearchParams().get("id") ?? "";
  const entry = usePlan().byId.get(id);
  // Another goal is another page, with forms of its own.
  return entry ? <Detail key={id} entry={entry} /> : <GoalMissing />;
}

function Detail({ entry }: { entry: Entry }) {
  const i18n = useI18n();
  const today = useToday();
  const isHereOnly = useHereOnly();
  const router = useRouter();
  const { t, fmt } = i18n;
  const { id } = entry.goal;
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

  async function remove() {
    await deleteGoal(id);
    router.replace("/plans");
  }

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
            <Link href={goalPath(parent.goal.id)}>{parent.goal.title}</Link>
          </p>
        )}
        <h1>{goal.title}</h1>
        <p className="soft">
          {t.kind[goal.kind]}, {fmt.period(goal, year)}
          {isHereOnly(id) && `, ${t.reach.here}`}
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
            <ActionButton action={() => carryOver(id)} className="button primary">
              {{ day: t.attention.doToday, month: t.attention.toThisMonth, year: t.attention.toThisYear }[goal.kind]}
            </ActionButton>
          )}
          {isOpen && goal.metric === "check" && !repeats && (
            <ActionButton
              action={() => setDone(id, !progress.done)}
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
                    <Link href={`/?date=${date}`} prefetch={false}>
                      {day}
                    </Link>
                    <span>{isCount ? fmt.amount(amount, goal.unit) : t.attention.didIt}</span>
                    <ActionButton action={() => setLog(id, date, 0)} className={styles.removeLog}>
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
        <Link href={editPath(id)} className="button compact">
          {t.goal.edit}
        </Link>
        {isOpen && !progress.done && progress.pace !== "ended" && (
          <ActionButton action={() => setClosed(id, true)}>{t.goal.wrapUp}</ActionButton>
        )}
        {!isOpen && <ActionButton action={() => setClosed(id, false)}>{t.goal.reopen}</ActionButton>}
        <Confirm
          label={t.goal.remove}
          question={t.goal.removeAsk}
          answers={[{ label: t.goal.removeYes, action: remove, isDanger: true }]}
        />
        {isOpen && !progress.done && progress.pace !== "ended" && (
          <p className={`soft small ${styles.hint}`}>{t.goal.wrapUpHint}</p>
        )}
      </footer>
    </article>
  );
}
