import type { ParentOption } from "@/components/goal-form";
import { yearOf } from "./dates";
import type { I18n } from "./i18n";
import type { Plan } from "./plan";

/** Goals another goal can be put under: open ones, plus the one already chosen. */
export function getParentOptions({ fmt }: I18n, plan: Plan, today: string, currentId?: string | null): ParentOption[] {
  return plan.entries
    .filter(({ goal }) => goal.kind !== "day")
    .filter(({ goal }) => goal.id === currentId || (!goal.closedOn && goal.endDate >= today))
    .map(({ goal }) => ({
      id: goal.id,
      kind: goal.kind,
      label: `${goal.title} (${fmt.period(goal, yearOf(today))})`,
    }));
}
