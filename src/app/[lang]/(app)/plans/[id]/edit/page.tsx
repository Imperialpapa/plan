import type { Metadata } from "next";
import { Suspense } from "react";
import { GoalForm } from "@/components/goal-form";
import { GoalMissing } from "@/components/goal-missing";
import { PageSkeleton } from "@/components/page-skeleton";
import { getParentOptions } from "@/lib/goal-options";
import { getI18n } from "@/lib/i18n/server";
import { getPlan, getToday } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.form.editTitle };
}

export default async function EditGoalPage({ params }: PageProps<"/[lang]/plans/[id]/edit">) {
  const { t } = await getI18n();
  return (
    <div className="wrap narrow page">
      <h1 style={{ marginBottom: 28 }}>{t.form.editTitle}</h1>
      <Suspense fallback={<PageSkeleton />}>
        <EditGoal params={params} />
      </Suspense>
    </div>
  );
}

async function EditGoal({ params }: Pick<PageProps<"/[lang]/plans/[id]/edit">, "params">) {
  const [i18n, plan, today, { id }] = await Promise.all([getI18n(), getPlan(), getToday(), params]);
  const entry = plan.byId.get(id);
  if (!entry) return <GoalMissing />;
  const { kind, title, note, parentId, startDate, endDate, repeatDays, metric, target, unit } = entry.goal;
  const initial = { kind, title, note, parentId, startDate, endDate, repeatDays, metric, target, unit };
  return (
    <GoalForm
      key={`${id} ${JSON.stringify(initial)}`}
      goalId={id}
      initial={initial}
      parents={getParentOptions(i18n, plan, today, parentId)}
      today={today}
      isLocked={entry.logs.size > 0}
    />
  );
}
