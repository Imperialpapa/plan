"use client";

import { useSearchParams } from "next/navigation";
import { GoalForm } from "@/components/goal-form";
import { EVERY_DAY, isDate, minDate, yearStart } from "@/lib/dates";
import { habitEnd, stepKind, yearToPlan } from "@/lib/defaults";
import { useToday } from "@/lib/device/today";
import { usePlan } from "@/lib/device/use-device";
import type { GoalInput } from "@/lib/goal-input";
import { getParentOptions } from "@/lib/goal-options";
import { useI18n } from "@/lib/i18n/client";
import { type Goal, type Kind, KINDS } from "@/lib/plan";

export function NewGoal() {
  const i18n = useI18n();
  const plan = usePlan();
  const today = useToday();
  const query = useSearchParams();
  const parent = plan.byId.get(query.get("parent") ?? "")?.goal;
  const kind = KINDS.find((k) => k === query.get("kind")) ?? (parent ? stepKind(parent.kind) : "day");
  const asked = query.get("date");
  const date = isDate(asked) ? asked : getDate(kind, parent, today);
  const repeats = kind === "day" && query.get("repeat") === "1";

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
