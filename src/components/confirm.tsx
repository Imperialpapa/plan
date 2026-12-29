"use client";

import { type ReactNode, useId } from "react";
import { useI18n } from "@/lib/i18n/client";
import styles from "./confirm.module.css";
import { Unfold } from "./unfold";
import { useAction } from "./use-action";

type Answer = { label: string; action: () => Promise<unknown>; isDanger?: boolean };

type ConfirmProps = { label: string; question: ReactNode; answers: Answer[]; className?: string };

/** A button that asks once more, right where it is, before it does what can't easily be undone. */
export function Confirm({ className, ...question }: ConfirmProps) {
  return (
    <Unfold label={question.label} className={className}>
      {({ done, cancel }) => <Question {...question} onDone={done} onCancel={cancel} />}
    </Unfold>
  );
}

type QuestionProps = Omit<ConfirmProps, "className"> & { onDone?: () => void; onCancel: () => void };

export function Question({ label, question, answers, onDone, onCancel }: QuestionProps) {
  const { t } = useI18n();
  const id = useId();
  const { isPending, run } = useAction();
  return (
    <div className={styles.ask} role="alertdialog" aria-label={label} aria-describedby={id}>
      <p id={id}>{question}</p>
      {answers.map((answer) => (
        <button
          key={answer.label}
          type="button"
          className={`button compact ${answer.isDanger ? "danger" : ""}`}
          disabled={isPending}
          onClick={() =>
            run(async () => {
              await answer.action();
              onDone?.();
            })
          }
        >
          {answer.label}
        </button>
      ))}
      <button type="button" className="button compact" autoFocus onClick={onCancel}>
        {t.common.cancel}
      </button>
    </div>
  );
}
