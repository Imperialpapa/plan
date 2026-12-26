import type { Metadata } from "next";
import { Suspense } from "react";
import { GoalForm } from "@/components/goal-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { EVERY_DAY, isDate, minDate, yearStart } from "@/lib/dates";
import { habitEnd, stepKind, yearToPlan } from "@/lib/defaults";
import type { GoalInput } from "@/lib/goal-input";
import { getParentOptions } from "@/lib/goal-options";
import { getI18n } from "@/lib/i18n/server";
import { type Goal, type Kind, KINDS } from "@/lib/plan";
import { getPlan, getToday } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.form.newTitle };
}

export default async function NewGoalPage({ searchParams }: PageProps<"/[lang]/plans/new">) {
  const { t } = await getI18n();
  return (
    <div className="wrap narrow page">
      <h1 style={{ marginBottom: 28 }}>{t.form.newTitle}</h1>
      <Suspense fallback={<PageSkeleton />}>
        <NewGoal searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewGoal({ searchParams }: Pick<PageProps<"/[lang]/plans/new">, "searchParams">) {
  const [i18n, plan, today, query] = await Promise.all([getI18n(), getPlan(), getToday(), searchParams]);
  const parent = typeof query.parent === "string" ? plan.byId.get(query.parent)?.goal : undefined;
  const kind = KINDS.find((k) => k === query.kind) ?? (parent ? stepKind(parent.kind) : "day");
  const date = isDate(query.date) ? query.date : getDate(kind, parent, today);
  const repeats = kind === "day" && query.repeat === "1";

  const initial: GoalInput = {
    kind,
    title: "",
    note: "",
    parentId: parent?.id ?? null,
    startDate: kind === "event" ? minDate(today, date) : date,
    endDate: repeats ? habitEnd(date) : date,
    repeatDays: repeats ? EVERY_DAY : 0,
    metric: "check",
    target: null,
    unit: "",
  };
  return (
    <GoalForm
      // A different starting point is a different form.
      key={JSON.stringify(initial)}
      goalId={null}
      initial={initial}
      parents={getParentOptions(i18n, plan, today, parent?.id)}
      today={today}
      isLocked={false}
    />
  );
}

/** A day inside the period to offer: around now, unless the goal it belongs to runs at another time. */
function getDate(kind: Kind, parent: Goal | undefined, today: string): string {
  if (!parent) return kind === "year" ? yearStart(yearToPlan(today)) : today;
  if (parent.startDate <= today && today <= parent.endDate) return today;
  return kind === "event" ? parent.endDate : parent.startDate;
}
