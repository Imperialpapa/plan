import Link from "next/link";
import type { ReactNode } from "react";
import { carryOverAction, setClosedAction, setLogAction } from "@/lib/actions";
import { diffDays, yearOf } from "@/lib/dates";
import type { I18n } from "@/lib/i18n";
import type { Attention } from "@/lib/plan";
import { ActionButton } from "./action-button";
import { GoalRow } from "./goal-row";
import styles from "./attention-list.module.css";
import { LogForm } from "./log-form";

const SHOWN = 5;

/** Goals that need a decision or a push, each with the buttons to act on it right there. */
export function AttentionList({ i18n, items, today }: { i18n: I18n; items: Attention[]; today: string }) {
  const { t } = i18n;
  if (!items.length) return null;
  const row = (item: Attention) => (
    <GoalRow
      key={item.entry.goal.id}
      i18n={i18n}
      entry={item.entry}
      today={today}
      isBrief
      message={getMessage(i18n, item, today)}
      actions={getActions(i18n, item, today)}
    />
  );
  const rest = items.slice(SHOWN);
  return (
    <section aria-labelledby="attention" className={styles.section}>
      <h2 id="attention">{t.attention.title}</h2>
      <ul>{items.slice(0, SHOWN).map(row)}</ul>
      {rest.length > 0 && (
        <details className={styles.rest}>
          <summary>{t.attention.more(rest.length)}</summary>
          <ul>{rest.map(row)}</ul>
        </details>
      )}
    </section>
  );
}

function getMessage({ t, fmt }: I18n, item: Attention, today: string): string | undefined {
  const words = t.attention;
  const { goal } = item.entry;
  const { actual, total, daysLeft } = item.progress;
  switch (item.type) {
    case "overdue": {
      if (goal.kind === "event") return words.eventPassed;
      if (goal.kind === "day") {
        const late = diffDays(goal.startDate, today);
        return goal.startDate < goal.endDate && late >= 3
          ? words.postponedTask(late)
          : words.missedTask(fmt.day(goal.endDate, yearOf(today)));
      }
      if (goal.metric !== "count") return words.overCheck;
      return words.overAmount(fmt.amount(actual, goal.unit), fmt.amount(total, goal.unit));
    }
    case "slipping":
      return words.slipping(item.done, item.scheduled);
    case "dueSoon":
      return words.dueSoon(daysLeft);
    case "noSteps":
      return words.noSteps;
    case "behind":
      // The status line already says how far behind, and how to catch up.
      return undefined;
  }
}

function getActions({ t }: I18n, item: Attention, today: string): ReactNode {
  const words = t.attention;
  const { goal } = item.entry;
  const close = (label: string) => (
    <ActionButton action={setClosedAction.bind(null, goal.id, true)}>{label}</ActionButton>
  );
  const done = (date: string) =>
    goal.metric === "check" && (
      <ActionButton action={setLogAction.bind(null, goal.id, date, 1)} className="button compact primary">
        {words.didIt}
      </ActionButton>
    );

  switch (item.type) {
    case "overdue": {
      const carry = { day: words.doToday, month: words.toThisMonth, year: words.toThisYear, event: null }[goal.kind];
      return (
        <>
          {/* Saved under the last day it was planned for, not under today. */}
          {done(goal.endDate)}
          {carry && <ActionButton action={carryOverAction.bind(null, goal.id)}>{carry}</ActionButton>}
          {close(goal.kind === "day" ? words.drop : words.wrapUp)}
        </>
      );
    }
    case "behind":
      return <LogForm goalId={goal.id} title={goal.title} unit={goal.unit} today={today} />;
    case "slipping":
      return (
        <Link href={`/plans/${goal.id}/edit`} className="button compact">
          {words.changeDays}
        </Link>
      );
    case "dueSoon":
      return done(today);
    case "noSteps":
      return (
        <Link href={`/plans/new?parent=${goal.id}`} className="button compact">
          {words.addStep}
        </Link>
      );
  }
}
