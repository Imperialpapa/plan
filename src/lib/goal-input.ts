import { z } from "zod";
import { countWeekdays, isDate, monthEnd, monthOf, yearEnd, yearOf } from "./dates";
import { AMOUNT_MAX, NOTE_MAX, TITLE_MAX, UNIT_MAX } from "./limits";
import { KINDS, METRICS } from "./plan";

const planDate = z.string().refine(isDate);
/** Amounts keep two decimals, like the database column. */
export const amountSchema = z
  .number()
  .min(0)
  .max(AMOUNT_MAX)
  .transform((n) => Math.round(n * 100) / 100);

/** Field → what is wrong with it. The form turns the code into words. */
export type GoalErrors = Partial<
  Record<"title" | "period" | "repeat" | "metric" | "target" | "note" | "parent", string>
>;

export const goalInputSchema = z
  .object({
    kind: z.enum(KINDS),
    title: z.string().trim().min(1).max(TITLE_MAX),
    note: z.string().trim().max(NOTE_MAX),
    parentId: z.uuid().nullable(),
    startDate: planDate,
    endDate: planDate,
    repeatDays: z.number().int().min(0).max(127),
    metric: z.enum(METRICS),
    target: amountSchema.nullable(),
    unit: z.string().trim().max(UNIT_MAX),
  })
  .superRefine((g, ctx) => {
    const fail = (path: string) => ctx.addIssue({ code: "custom", path: [path] });
    if (g.endDate < g.startDate) fail("endDate");
    // These may start on any day, because goals are often made partway through.
    if (g.kind === "year" && g.endDate !== yearEnd(yearOf(g.endDate))) fail("endDate");
    if (g.kind === "month" && g.endDate !== monthEnd(yearOf(g.endDate), monthOf(g.endDate))) fail("endDate");
    if (g.repeatDays > 0) {
      if (g.kind !== "day" || countWeekdays(g.startDate, g.endDate, g.repeatDays) === 0) fail("repeatDays");
    }
    if (g.metric === "children" && g.kind === "day") fail("metric");
    if (g.metric === "count" && !(g.target && g.target > 0)) fail("target");
  })
  .transform((g) => (g.metric === "count" ? g : { ...g, target: null, unit: "" }));

export type GoalInput = z.output<typeof goalInputSchema>;

const FIELD: Record<string, keyof GoalErrors> = {
  title: "title",
  note: "note",
  startDate: "period",
  endDate: "period",
  repeatDays: "repeat",
  metric: "metric",
  target: "target",
  unit: "target",
  parentId: "parent",
};

export function parseGoalInput(
  value: unknown,
): { ok: true; input: GoalInput } | { ok: false; errors: GoalErrors } {
  const parsed = goalInputSchema.safeParse(value);
  if (parsed.success) return { ok: true, input: parsed.data };
  const errors: GoalErrors = {};
  for (const issue of parsed.error.issues) {
    const field = FIELD[String(issue.path[0])] ?? "title";
    errors[field] ??= issue.code === "too_big" ? "tooLong" : "invalid";
  }
  return { ok: false, errors };
}
