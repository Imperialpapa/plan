"use client";

import { type FormEvent, useRef } from "react";
import { addTask } from "@/lib/device/actions";
import { useI18n } from "@/lib/i18n/client";
import { TITLE_MAX } from "@/lib/limits";
import styles from "./day-list.module.css";
import { useAction } from "./use-action";

/** Adds a one-day task by typing it. */
export function QuickAdd({ date }: { date: string }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const { run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    const field = input.current;
    const title = field?.value.trim();
    if (!field || !title) return field?.focus();
    field.value = "";
    run(async () => {
      try {
        await addTask(title, date);
      } catch (error) {
        // Give the words back instead of losing them.
        if (!field.value) field.value = title;
        throw error;
      }
    });
  }

  return (
    <form onSubmit={submit} className={styles.add}>
      <input
        ref={input}
        type="text"
        className="input"
        maxLength={TITLE_MAX}
        autoComplete="off"
        enterKeyHint="done"
        aria-label={t.today.quickAdd}
        placeholder={t.today.quickAdd}
      />
      <button type="submit" className="button primary">
        {t.today.quickAddButton}
      </button>
    </form>
  );
}
