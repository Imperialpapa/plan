"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { parseAmount } from "@/lib/amount";
import { EVERY_DAY, hasWeekday, monthEnd, monthOf, monthStart, yearEnd, yearOf, yearStart } from "@/lib/dates";
import { habitEnd, startWithin, yearToPlan } from "@/lib/defaults";
import { saveGoal, type SaveResult } from "@/lib/device/actions";
import { stepsUnder } from "@/lib/device/goals";
import { useDevice } from "@/lib/device/use-device";
import type { GoalInput } from "@/lib/goal-input";
import { useI18n } from "@/lib/i18n/client";
import { WEEK_ORDER } from "@/lib/i18n/format";
import { NOTE_MAX, TITLE_MAX, UNIT_MAX } from "@/lib/limits";
import { goalPath } from "@/lib/paths";
import { canContain, type Kind, KINDS, type Metric, METRICS } from "@/lib/plan";
import { Choice, Choices } from "./choices";
import styles from "./goal-form.module.css";
import { ReachChoice } from "./reach-choice";
import { useAction } from "./use-action";

export type ParentOption = { id: string; kind: Kind; label: string };

type GoalFormProps = {
  /** Null when adding a new goal. */
  goalId: string | null;
  initial: GoalInput;
  parents: ParentOption[];
  today: string;
  /** Something is logged, so what a log means can't change any more. */
  isLocked: boolean;
};

type Errors = Extract<SaveResult, { ok: false }>["errors"];

/** Last year to five years ahead, plus the one already chosen. */
const getYears = (thisYear: number, chosen: number) =>
  [...new Set([chosen, ...Array.from({ length: 7 }, (_, i) => thisYear - 1 + i)])].sort();

export function GoalForm(props: GoalFormProps) {
  // Pages stay in memory after you leave them. A new number gives a fresh
  // form once this one has been saved, while an unfinished draft is kept.
  const [round, setRound] = useState(0);
  return <Fields key={round} {...props} onSaved={() => setRound(round + 1)} />;
}

function Fields({ goalId, initial, parents, today, isLocked, onSaved }: GoalFormProps & { onSaved: () => void }) {
  const { t, fmt } = useI18n();
  const words = t.form;
  const router = useRouter();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const { isPending, run } = useAction();
  const [errors, setErrors] = useState<Errors>({});

  const [kind, setKind] = useState(initial.kind);
  const [title, setTitle] = useState(initial.title);

  // Each kind has dates of its own, so trying another kind loses nothing.
  const startsAs = (k: Kind) => initial.kind === k;
  const [goalYear, setGoalYear] = useState(startsAs("year") ? yearOf(initial.endDate) : yearToPlan(today));
  const [monthYear, setMonthYear] = useState(yearOf(startsAs("month") ? initial.endDate : today));
  const [month, setMonth] = useState(monthOf(startsAs("month") ? initial.endDate : today));
  const [repeats, setRepeats] = useState(initial.repeatDays > 0);
  const [weekdays, setWeekdays] = useState(initial.repeatDays || EVERY_DAY);
  // The one day of a task, or the first day of a habit.
  const [day, setDay] = useState(!startsAs("day") ? today : repeats ? initial.startDate : initial.endDate);
  const [lastDay, setLastDay] = useState(repeats ? initial.endDate : habitEnd(day));
  const [eventDate, setEventDate] = useState(startsAs("event") ? initial.endDate : today);
  const [prepFrom, setPrepFrom] = useState(startsAs("event") ? initial.startDate : today);

  const [metric, setMetric] = useState<Metric>(initial.metric);
  const [target, setTarget] = useState(initial.target === null ? "" : String(initial.target));
  const [unit, setUnit] = useState(initial.unit);
  const [parentId, setParentId] = useState(initial.parentId ?? "");
  const [note, setNote] = useState(initial.note);
  const [pickedReach, setPickedReach] = useState<boolean | null>(null);

  // Known from the start, so the page of a new goal can be fetched while the person is still writing.
  const [newId] = useState(() => crypto.randomUUID());
  useEffect(() => {
    if (goalId === null) router.prefetch(goalPath(newId));
  }, [goalId, newId, router]);

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const isRepeating = kind === "day" && repeats;
  const metrics = METRICS.filter((m) => m !== "children" || kind !== "day");
  const chosenMetric = metrics.includes(metric) ? metric : "check";
  const allowedParents = parents.filter((p) => canContain(p.kind, kind));
  // It may be on another device only. Then it stays until the person picks something else.
  const isUnseen = parentId !== "" && !parents.some((p) => p.id === parentId);
  const chosenParent = isUnseen || allowedParents.some((p) => p.id === parentId) ? parentId : "";

  // Until the person says otherwise, a new goal stays on this device when the goal it belongs to does.
  const { goals, share } = useDevice();
  const usualReach = goalId
    ? goals.get(goalId)?.isShared === true
    : share?.sharesNew.value === true && goals.get(chosenParent)?.isShared !== false;
  const isShared = pickedReach ?? usualReach;
  const steps = goalId && usualReach && !isShared ? stepsUnder(goals, goalId).length : 0;

  function getPeriod(): Pick<GoalInput, "startDate" | "endDate"> {
    // While its last day stays the same, an edited goal keeps the day it first started on.
    const between = (start: string, end: string) =>
      goalId !== null && initial.repeatDays === 0 && end === initial.endDate
        ? initial
        : { startDate: startWithin(start, end, today), endDate: end };
    switch (kind) {
      case "year":
        return between(yearStart(goalYear), yearEnd(goalYear));
      case "month":
        return between(monthStart(monthYear, month), monthEnd(monthYear, month));
      case "day":
        return repeats ? { startDate: day, endDate: lastDay } : between(day, day);
      case "event":
        return { startDate: prepFrom, endDate: eventDate };
    }
  }

  function changeKind(next: Kind) {
    setKind(next);
    setErrors({});
  }

  function changeEventDate(next: string) {
    setEventDate(next);
    if (next && next < prepFrom) setPrepFrom(next);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const { startDate, endDate } = getPeriod();
    const input: GoalInput = {
      kind,
      title,
      note,
      parentId: chosenParent || null,
      startDate,
      endDate,
      repeatDays: isRepeating ? weekdays : 0,
      metric: chosenMetric,
      target: chosenMetric === "count" ? parseAmount(target) : null,
      unit,
    };
    run(async () => {
      const goal = { id: goalId ?? newId, isNew: goalId === null };
      const result = await saveGoal(goal, input, isShared);
      if (!result.ok) return setErrors(result.errors);
      const isTask = kind === "day" && !repeats && goalId === null;
      onSaved();
      router.push(!isTask ? goalPath(goal.id) : endDate === today ? "/" : `/?date=${endDate}`);
    });
  }

  const describe = (field: keyof Errors) => ({
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${id}-${field}-error` : undefined,
  });
  const problem = (field: keyof Errors, text: string) =>
    errors[field] && (
      <p id={`${id}-${field}-error`} className="error" role="alert">
        {text}
      </p>
    );
  const dateInput = (name: string, label: string, value: string, onChange: (v: string) => void, extra = {}) => (
    <div className="field">
      <label htmlFor={`${id}-${name}`}>{label}</label>
      <input
        id={`${id}-${name}`}
        type="date"
        className="input"
        min="2000-01-01"
        max="2100-12-31"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        {...extra}
      />
    </div>
  );
  const yearSelect = (value: number, onChange: (year: number) => void) => (
    <div className="field">
      <label htmlFor={`${id}-year`}>{words.year}</label>
      <select id={`${id}-year`} className="input" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {getYears(yearOf(today), value).map((y) => (
          <option key={y} value={y}>
            {fmt.year(y)}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <form ref={form} onSubmit={submit} noValidate className={styles.form}>
      {goalId === null && (
        <Choices legend={words.kind} className={styles.kinds}>
          {KINDS.map((k) => (
            <Choice
              key={k}
              name={`${id}-kind`}
              checked={kind === k}
              onSelect={() => changeKind(k)}
              label={t.kind[k]}
              hint={words.kindHint[k]}
            />
          ))}
        </Choices>
      )}

      <div className="field">
        <label htmlFor={`${id}-title`}>{words.title}</label>
        <input
          id={`${id}-title`}
          type="text"
          className="input"
          autoComplete="off"
          maxLength={TITLE_MAX}
          placeholder={words.placeholder[kind]}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-required="true"
          {...describe("title")}
        />
        {problem("title", errors.title === "tooLong" ? words.errors.titleLong(TITLE_MAX) : words.errors.title)}
      </div>

      {kind === "day" && (
        <Choices legend={words.how} isDisabled={isLocked}>
          <Choice name={`${id}-how`} checked={!repeats} onSelect={() => setRepeats(false)} label={words.once} />
          <Choice name={`${id}-how`} checked={repeats} onSelect={() => setRepeats(true)} label={words.repeat} />
        </Choices>
      )}

      {isRepeating && (
        <fieldset className={styles.weekdayGroup} aria-describedby={errors.repeat ? `${id}-repeat-error` : undefined}>
          <legend className="legend">{words.weekdays}</legend>
          <div className={styles.weekdays}>
            {WEEK_ORDER.map((w) => (
              <label key={w} className={styles.weekday}>
                <input
                  type="checkbox"
                  aria-label={fmt.weekdayLong(w)}
                  checked={hasWeekday(weekdays, w)}
                  onChange={() => setWeekdays(weekdays ^ (1 << w))}
                />
                <span>{fmt.weekday(w)}</span>
              </label>
            ))}
          </div>
          {problem("repeat", words.errors.repeat)}
        </fieldset>
      )}

      <div>
        <div className={styles.pair}>
          {kind === "year" && yearSelect(goalYear, setGoalYear)}
          {kind === "month" && yearSelect(monthYear, setMonthYear)}
          {kind === "month" && (
            <div className="field">
              <label htmlFor={`${id}-month`}>{words.month}</label>
              <select
                id={`${id}-month`}
                className="input"
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
              >
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {fmt.month(i + 1)}
                  </option>
                ))}
              </select>
            </div>
          )}
          {kind === "day" && !repeats && dateInput("date", words.date, day, setDay, describe("period"))}
          {isRepeating && (
            <>
              {dateInput("from", words.from, day, setDay)}
              {dateInput("to", words.to, lastDay, setLastDay, describe("period"))}
            </>
          )}
          {kind === "event" && (
            <>
              {dateInput("event", words.eventDate, eventDate, changeEventDate, describe("period"))}
              {dateInput("prep", words.prepFrom, prepFrom, setPrepFrom)}
            </>
          )}
        </div>
        {problem("period", words.errors.period)}
      </div>

      <Choices legend={words.metric} className={styles.metrics} isDisabled={isLocked}>
        {metrics.map((m) => (
          <Choice
            key={m}
            name={`${id}-metric`}
            checked={chosenMetric === m}
            onSelect={() => setMetric(m)}
            label={words.metricName[m]}
            hint={words.metricHint[m]}
          />
        ))}
      </Choices>
      {isLocked && <p className="soft small">{words.locked}</p>}

      {chosenMetric === "count" && (
        <div>
          <div className={styles.pair}>
            <div className="field">
              <label htmlFor={`${id}-target`}>{isRepeating ? words.targetPerDay : words.target}</label>
              <input
                id={`${id}-target`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                className="input"
                placeholder="0"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                aria-required="true"
                {...describe("target")}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-unit`}>{words.unit}</label>
              <input
                id={`${id}-unit`}
                type="text"
                autoComplete="off"
                className="input"
                maxLength={UNIT_MAX}
                placeholder={words.unitPlaceholder}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </div>
          </div>
          {problem("target", words.errors.target)}
        </div>
      )}

      {(allowedParents.length > 0 || isUnseen) && (
        <div className="field">
          <label htmlFor={`${id}-parent`}>
            {words.parent} <span className="soft small">({t.common.optional})</span>
          </label>
          <select
            id={`${id}-parent`}
            className="input"
            value={chosenParent}
            onChange={(e) => setParentId(e.target.value)}
            {...describe("parent")}
          >
            <option value="">{words.noParent}</option>
            {isUnseen && <option value={parentId}>{words.unseenParent}</option>}
            {allowedParents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          {problem("parent", words.errors.parent)}
        </div>
      )}

      <div className="field">
        <label htmlFor={`${id}-note`}>
          {words.note} <span className="soft small">({t.common.optional})</span>
        </label>
        <textarea
          id={`${id}-note`}
          className="input"
          maxLength={NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          {...describe("note")}
        />
        {problem("note", words.errors.noteLong(NOTE_MAX))}
      </div>

      {share && (
        <div className={styles.reach}>
          <ReachChoice legend={t.reach.ask} isShared={isShared} onSelect={setPickedReach} />
          {steps > 0 && <p className="soft small">{t.reach.stepsToo(steps)}</p>}
        </div>
      )}

      {(errors.form || errors.metric) && (
        <p className="error" role="alert">
          {errors.form === "notFound" ? words.errors.notFound : words.locked}
        </p>
      )}
      <div className={styles.buttons}>
        <button type="submit" className="button primary" disabled={isPending}>
          {goalId === null ? words.create : t.common.save}
        </button>
        <button type="button" className="button" onClick={() => router.back()}>
          {t.common.cancel}
        </button>
      </div>
    </form>
  );
}
