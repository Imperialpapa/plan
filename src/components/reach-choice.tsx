"use client";

import { useId } from "react";
import { useI18n } from "@/lib/i18n/client";
import { Choice, Choices } from "./choices";

type ReachChoiceProps = { legend: string; isShared: boolean; onSelect: (isShared: boolean) => void };

/** Asks whether goals should show on all of the person's devices or stay on this one. */
export function ReachChoice({ legend, isShared, onSelect }: ReachChoiceProps) {
  const { t } = useI18n();
  const name = useId();
  return (
    <Choices legend={legend}>
      <Choice
        name={name}
        checked={isShared}
        onSelect={() => onSelect(true)}
        label={t.reach.all}
        hint={t.reach.allHint}
      />
      <Choice
        name={name}
        checked={!isShared}
        onSelect={() => onSelect(false)}
        label={t.reach.here}
        hint={t.reach.hereHint}
      />
    </Choices>
  );
}
