"use client";

import { useLayoutEffect, useState } from "react";
import { deleteGoalAction } from "@/lib/actions";
import { useI18n } from "@/lib/i18n/client";
import styles from "./delete-goal.module.css";
import { useAction } from "./use-action";

/** Asks once more in place before deleting. */
export function DeleteGoal({ goalId }: { goalId: string }) {
  const { t } = useI18n();
  const [isAsking, setIsAsking] = useState(false);
  const { isPending, run } = useAction();

  // The page may be kept in memory after leaving; don't come back to an open question.
  useLayoutEffect(() => () => setIsAsking(false), []);

  if (!isAsking) {
    return (
      <button type="button" className="button compact" onClick={() => setIsAsking(true)}>
        {t.goal.remove}
      </button>
    );
  }
  return (
    <div className={styles.ask} role="alertdialog" aria-label={t.goal.remove} aria-describedby="delete-question">
      <p id="delete-question">{t.goal.removeAsk}</p>
      <button
        type="button"
        className="button compact danger"
        disabled={isPending}
        onClick={() => run(() => deleteGoalAction(goalId))}
      >
        {t.goal.removeYes}
      </button>
      <button type="button" className="button compact" autoFocus onClick={() => setIsAsking(false)}>
        {t.common.cancel}
      </button>
    </div>
  );
}
