import Link from "next/link";
import { yearOf } from "@/lib/dates";
import { useHereOnly } from "@/lib/device/use-device";
import type { I18n } from "@/lib/i18n";
import { goalPath } from "@/lib/paths";
import { type Entry, getProgress } from "@/lib/plan";
import styles from "./event-list.module.css";
import { GoalRuler } from "./goal-ruler";
import { getStatus } from "./goal-status";

/** Events led by how many days are left. Those with something to prepare show how it is going. */
export function EventList({ i18n, events, today }: { i18n: I18n; events: Entry[]; today: string }) {
  const { t, fmt } = i18n;
  const isHereOnly = useHereOnly();
  return (
    <ul>
      {events.map((entry) => {
        const { goal } = entry;
        const progress = getProgress(entry, today);
        const status = getStatus(i18n, entry, progress, today);
        const hasPrep = goal.metric !== "check";
        return (
          <li key={goal.id} className={styles.event}>
            <span className={styles.countdown}>{t.dDay(progress.daysLeft)}</span>
            <div className={styles.body}>
              <Link href={goalPath(goal.id)} className={styles.title}>
                {goal.title}
              </Link>
              <p className="soft small">
                {fmt.day(goal.endDate, yearOf(today))}
                {isHereOnly(goal.id) && `, ${t.reach.here}`}
              </p>
              {hasPrep && (
                <>
                  <GoalRuler i18n={i18n} entry={entry} progress={progress} today={today} />
                  <p className="small">{status.text}</p>
                </>
              )}
              {!hasPrep && progress.done && <p className="small">{status.text}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
