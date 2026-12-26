"use client";

import { type ReactNode, useId, useLayoutEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/client";
import styles from "./confirm.module.css";
import { useAction } from "./use-action";

type Answer = { label: string; action: () => Promise<unknown>; isDanger?: boolean };

type ConfirmProps = { label: string; question: ReactNode; answers: Answer[]; className?: string };

/** A button that asks once more, right where it is, before it does what can't easily be undone. */
export function Confirm({ label, question, answers, className = "button compact" }: ConfirmProps) {
  const { t } = useI18n();
  const id = useId();
  const [stage, setStage] = useState<"start" | "asking" | "cancelled">("start");
  const { isPending, run } = useAction();

  // The page may be kept in memory after leaving; don't come back to an open question.
  useLayoutEffect(() => () => setStage("start"), []);

  if (stage !== "asking") {
    return (
      <button type="button" className={className} autoFocus={stage === "cancelled"} onClick={() => setStage("asking")}>
        {label}
      </button>
    );
  }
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
              setStage("start");
            })
          }
        >
          {answer.label}
        </button>
      ))}
      <button type="button" className="button compact" autoFocus onClick={() => setStage("cancelled")}>
        {t.common.cancel}
      </button>
    </div>
  );
}
