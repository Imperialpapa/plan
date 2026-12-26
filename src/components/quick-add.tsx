"use client";

import { type FormEvent, useOptimistic, useRef } from "react";
import { addTaskAction } from "@/lib/actions";
import { useI18n } from "@/lib/i18n/client";
import { TITLE_MAX } from "@/lib/limits";
import styles from "./day-list.module.css";
import { notify } from "./notices";
import { useAction } from "./use-action";

/** Adds a one-day task by typing it. It shows in the list right away, dimmed until saved. */
export function QuickAdd({ date }: { date: string }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [waiting, addWaiting] = useOptimistic<string[], string>([], (list, title) => [...list, title]);
  const { run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    const field = input.current;
    const title = field?.value.trim();
    if (!field || !title) return field?.focus();
    field.value = "";
    run(async () => {
      addWaiting(title);
      try {
        const result = await addTaskAction(title, date);
        if (!result.ok) notify(t.common.failed);
      } catch (error) {
        // Give the words back instead of losing them.
        if (!field.value) field.value = title;
        throw error;
      }
    });
  }

  return (
    <>
      {waiting.map((title, i) => (
        <p key={i} className={styles.waiting}>
          {title}
        </p>
      ))}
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
    </>
  );
}
