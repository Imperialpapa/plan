"use client";

import Link from "next/link";
import { useOptimistic, useState } from "react";
import { parseAmount } from "@/lib/amount";
import { setLog } from "@/lib/device/actions";
import { useI18n } from "@/lib/i18n/client";
import { goalPath } from "@/lib/paths";
import styles from "./day-list.module.css";
import { Icon } from "./icon";
import { useAction } from "./use-action";

export type DayTaskData = {
  id: string;
  title: string;
  note: string;
  /** The day a tick is saved under. */
  date: string;
  /** Null for tasks that are simply done or not. */
  target: number | null;
  unit: string;
  /** Logged on `date`, and before it for a task that was put off. */
  amount: number;
  before: number;
  canLog: boolean;
};

export function DayTask({ task }: { task: DayTaskData }) {
  const { t, fmt } = useI18n();
  const [amount, setAmount] = useOptimistic(task.amount);
  const { run } = useAction();
  const target = task.target ?? 1;
  const total = task.before + amount;
  const isDone = total >= target;

  const save = (next: number) => {
    const value = Math.max(0, Math.round((next - task.before) * 100) / 100);
    run(() => {
      setAmount(value);
      return setLog(task.id, task.date, value);
    });
  };

  return (
    <li className={styles.task} data-done={isDone || undefined}>
      <input
        type="checkbox"
        className={styles.check}
        aria-label={t.today.toggle(task.title)}
        checked={isDone}
        disabled={!task.canLog}
        onChange={() => save(isDone ? 0 : target)}
      />
      <div className={styles.text}>
        <Link href={goalPath(task.id)} className={styles.title}>
          {task.title}
        </Link>
        {task.note && <span className={styles.note}>{task.note}</span>}
      </div>
      {task.target !== null && (
        <div className={styles.stepper}>
          <button
            type="button"
            aria-label={t.today.less(task.title)}
            disabled={!task.canLog || amount <= 0}
            onClick={() => save(total - 1)}
          >
            <Icon name="minus" size={20} />
          </button>
          <AmountInput
            key={total}
            value={total}
            label={t.today.amountOf(task.title)}
            isDisabled={!task.canLog}
            onSave={save}
          />
          <span className={styles.target}>/ {fmt.amount(task.target, task.unit)}</span>
          <button
            type="button"
            aria-label={t.today.more(task.title)}
            disabled={!task.canLog}
            onClick={() => save(total + 1)}
          >
            <Icon name="plus" size={20} />
          </button>
        </div>
      )}
    </li>
  );
}

type AmountInputProps = { value: number; label: string; isDisabled: boolean; onSave: (value: number) => void };

/** Saves when the person presses Enter or leaves the field. */
function AmountInput({ value, label, isDisabled, onSave }: AmountInputProps) {
  const [text, setText] = useState(String(value));
  const commit = () => {
    const next = parseAmount(text);
    if (next === null) setText(String(value));
    else if (next !== value) onSave(next);
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={styles.amount}
      aria-label={label}
      disabled={isDisabled}
      value={text}
      size={Math.max(2, text.length)}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}
