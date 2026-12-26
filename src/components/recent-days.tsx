import { type Entry, recentDays } from "@/lib/plan";
import styles from "./recent-days.module.css";

/**
 * The last two weeks of a repeating goal, ending today. Days that were kept
 * are inked and join up, like the line along the tape. The words beside it
 * say how many, so this is only a picture.
 */
export function RecentDays({ entry, today }: { entry: Entry; today: string }) {
  return (
    <div className={styles.days} aria-hidden="true">
      {recentDays(entry, today).map(({ date, isPlanned, isDone }) => (
        <span
          key={date}
          className={styles.day}
          data-state={isDone ? "done" : isPlanned ? "open" : undefined}
          data-today={date === today || undefined}
        />
      ))}
    </div>
  );
}
