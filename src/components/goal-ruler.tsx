import { diffDays, monthOf, yearOf } from "@/lib/dates";
import type { I18n } from "@/lib/i18n";
import { type Entry, isRepeating, type Progress } from "@/lib/plan";
import { RecentDays } from "./recent-days";
import { Ruler } from "./ruler";

/** Divides the period the way people would: a year by months, a month by days. */
function getDivisions(start: string, end: string): { parts: number; tallEvery: number } {
  const days = diffDays(start, end) + 1;
  if (days <= 45) return { parts: days, tallEvery: days <= 10 ? 1 : 5 };
  if (days <= 180) return { parts: days / 7, tallEvery: 4 };
  const months = (yearOf(end) - yearOf(start)) * 12 + monthOf(end) - monthOf(start) + 1;
  return { parts: months, tallEvery: 3 };
}

type GoalRulerProps = { i18n: I18n; entry: Entry; progress: Progress; today: string };

export function GoalRuler({ i18n, entry, progress, today }: GoalRulerProps) {
  const { goal } = entry;
  const { t, fmt } = i18n;
  // A missed day can't be made up for, so habits show how it is going rather than how far along they are.
  if (isRepeating(goal)) return <RecentDays entry={entry} today={today} />;

  // A done-or-not goal has nothing to fill in, so its line only shows the time passing.
  const isTimeOnly = goal.metric === "check";
  const isSettled = progress.done || goal.closedOn !== null;
  const now = isSettled ? undefined : isTimeOnly ? progress.elapsed : progress.expected;

  const label = isTimeOnly
    ? progress.done
      ? t.status.barPlain(fmt.percent(1))
      : t.status.barTime(fmt.percent(progress.elapsed))
    : now === undefined
      ? t.status.barPlain(fmt.percent(progress.ratio))
      : t.status.bar(fmt.percent(progress.ratio), fmt.percent(now));

  return (
    <Ruler
      {...getDivisions(goal.startDate, goal.endDate)}
      value={isTimeOnly ? undefined : progress.ratio}
      now={now}
      isDone={progress.done}
      label={label}
    />
  );
}
