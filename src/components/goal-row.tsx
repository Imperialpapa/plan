import Link from "next/link";
import type { ReactNode } from "react";
import { useHereOnly } from "@/lib/device/use-device";
import type { I18n } from "@/lib/i18n";
import { goalPath } from "@/lib/paths";
import { type Entry, getProgress, isRepeating, overallRate } from "@/lib/plan";
import styles from "./goal-row.module.css";
import { GoalRuler } from "./goal-ruler";
import { getStatus } from "./goal-status";

type GoalRowProps = {
  i18n: I18n;
  entry: Entry;
  today: string;
  /** Small print above the ruler, such as the goal it belongs to. */
  note?: string;
  /** Replaces the status line, for example with a question. */
  message?: ReactNode;
  actions?: ReactNode;
  /** Leaves out the ruler, for goals that are not running or that show it elsewhere. */
  isBrief?: boolean;
};

export function GoalRow({ i18n, entry, today, note, message, actions, isBrief }: GoalRowProps) {
  const { goal } = entry;
  const { t, fmt } = i18n;
  const progress = getProgress(entry, today);
  const status = getStatus(i18n, entry, progress, today);

  const kept = overallRate(entry, today);
  const smallPrint = [note, useHereOnly()(goal.id) && t.reach.here].filter(Boolean).join(", ");

  let amount = "";
  if (isRepeating(goal)) amount = kept.scheduled ? fmt.percent(kept.done / kept.scheduled) : "";
  else if (goal.metric === "children" && progress.total) amount = fmt.percent(progress.ratio);
  else if (goal.metric === "count") amount = fmt.fraction(progress.actual, progress.total, goal.unit);
  else if (goal.kind === "event" && !progress.done && progress.daysLeft >= 0) amount = t.dDay(progress.daysLeft);

  return (
    <li className={styles.row}>
      <div className={styles.head}>
        <Link href={goalPath(goal.id)} className={styles.title}>
          {goal.title}
        </Link>
        {amount && <span className={styles.amount}>{amount}</span>}
      </div>
      {smallPrint && <p className="soft small">{smallPrint}</p>}
      {!isBrief && <GoalRuler i18n={i18n} entry={entry} progress={progress} today={today} />}
      <div className={styles.foot}>
        <p className={styles.status} data-tone={message ? "plain" : status.tone}>
          {message ?? (
            <>
              <span>{status.text}</span>
              {status.advice && <span className={styles.advice}>{status.advice}</span>}
            </>
          )}
        </p>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </li>
  );
}
