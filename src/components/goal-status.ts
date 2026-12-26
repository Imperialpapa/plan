import { yearOf } from "@/lib/dates";
import type { I18n } from "@/lib/i18n";
import { catchUp, type Entry, isRepeating, paceGap, type Progress, recentRate } from "@/lib/plan";

export type Tone = "good" | "bad" | "plain" | "quiet";
export type Status = { tone: Tone; text: string; advice?: string };

/** One sentence on where a goal stands, and what to do about it when it is late. */
export function getStatus({ t, fmt }: I18n, entry: Entry, progress: Progress, today: string): Status {
  const { goal } = entry;
  const year = yearOf(today);
  const words = t.status;

  switch (progress.pace) {
    case "upcoming":
      return { tone: "quiet", text: words.upcoming(fmt.day(goal.startDate, year)) };
    case "done":
      return { tone: "good", text: words.done(fmt.day(progress.doneOn ?? goal.endDate, year)) };
    case "closed":
      return { tone: "quiet", text: words.closed };
    case "ended":
      return { tone: "quiet", text: words.ended(fmt.percent(progress.ratio)) };
    case "overdue":
      if (goal.kind === "event") return { tone: "plain", text: t.attention.eventPassed };
      return { tone: "bad", text: words.overdue(fmt.day(goal.endDate, year)) };
  }

  const isBehind = progress.pace === "behind";
  if (isRepeating(goal)) {
    const { done, scheduled } = recentRate(entry, today);
    if (!scheduled) return { tone: "plain", text: words.justStarted };
    return { tone: isBehind ? "bad" : "plain", text: words.recent(done, scheduled) };
  }
  if (goal.metric === "children") {
    if (!progress.total) return { tone: "quiet", text: words.noSteps };
    return { tone: "plain", text: words.steps(progress.actual, progress.total) };
  }
  if (goal.metric === "count" && goal.kind !== "day") {
    const gap = paceGap(progress);
    const rate = catchUp(progress);
    if (isBehind) {
      return {
        tone: "bad",
        text: words.behind(fmt.amount(-gap, goal.unit)),
        advice: words.catchUp(fmt.amount(rate.amount, goal.unit), rate.per),
      };
    }
    if (progress.pace === "ahead") return { tone: "good", text: words.ahead(fmt.amount(gap, goal.unit)) };
    return { tone: "plain", text: words.onTrack };
  }
  // The countdown beside an event already says this.
  if (goal.kind === "event") return { tone: "plain", text: "" };
  return { tone: "plain", text: words.daysLeft(progress.daysLeft) };
}
