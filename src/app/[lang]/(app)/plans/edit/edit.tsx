"use client";

import { useSearchParams } from "next/navigation";
import { GoalForm } from "@/components/goal-form";
import { GoalMissing } from "@/components/goal-missing";
import { useToday } from "@/lib/device/today";
import { usePlan } from "@/lib/device/use-device";
import { getParentOptions } from "@/lib/goal-options";
import { useI18n } from "@/lib/i18n/client";

export function EditGoal() {
  const i18n = useI18n();
  const plan = usePlan();
  const today = useToday();
  const id = useSearchParams().get("id") ?? "";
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
