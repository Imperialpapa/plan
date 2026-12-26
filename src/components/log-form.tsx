"use client";

import { type FormEvent, useId, useRef, useState } from "react";
import { addLogAction } from "@/lib/actions";
import { parseAmount } from "@/lib/amount";
import { useI18n } from "@/lib/i18n/client";
import styles from "./log-form.module.css";
import { useAction } from "./use-action";

type LogFormProps = {
  goalId: string;
  title: string;
  unit: string;
  today: string;
  /** Lets the person log for an earlier day. */
  from?: string;
};

/** Adds an amount to a goal that fills up bit by bit. */
export function LogForm({ goalId, title, unit, today, from }: LogFormProps) {
  const { t } = useI18n();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [date, setDate] = useState(today);
  const [isWrong, setIsWrong] = useState(false);
  const { isPending, run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    const amount = parseAmount(text);
    if (!amount) {
      setIsWrong(true);
      input.current?.focus();
      return;
    }
    run(async () => {
      await addLogAction(goalId, date || today, amount);
      setText("");
    });
  }

  return (
    <form onSubmit={submit} className={styles.form} noValidate>
      {from && (
        <input
          type="date"
          className={`input ${styles.date}`}
          aria-label={t.log.date}
          value={date}
          min={from}
          max={today}
          onChange={(e) => setDate(e.target.value)}
        />
      )}
      <span className={styles.amount}>
        <input
          ref={input}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className="input"
          placeholder="0"
          aria-label={t.log.amountFor(title)}
          aria-invalid={isWrong || undefined}
          aria-describedby={isWrong ? `${id}-error` : undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setIsWrong(false);
          }}
        />
        {unit && <span className={styles.unit}>{unit}</span>}
      </span>
      <button type="submit" className="button compact" disabled={isPending}>
        {t.log.add}
      </button>
      {isWrong && (
        <p id={`${id}-error`} className={`error ${styles.error}`} role="alert">
          {t.form.errors.target}
        </p>
      )}
    </form>
  );
}
