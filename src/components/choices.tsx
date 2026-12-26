import type { ReactNode } from "react";
import styles from "./choices.module.css";

type ChoicesProps = {
  legend: string;
  /** Sets the columns the answers are laid out in. Two, unless told otherwise. */
  className?: string;
  isDisabled?: boolean;
  children: ReactNode;
};

/** A question with a few answers to pick one from. */
export function Choices({ legend, className = styles.halves, isDisabled, children }: ChoicesProps) {
  return (
    <fieldset className={styles.group} disabled={isDisabled}>
      <legend className="legend">{legend}</legend>
      <div className={`${styles.options} ${className}`}>{children}</div>
    </fieldset>
  );
}

type ChoiceProps = { name: string; checked: boolean; onSelect: () => void; label: string; hint?: string };

export function Choice({ name, checked, onSelect, label, hint }: ChoiceProps) {
  return (
    <label className={styles.choice}>
      <input type="radio" name={name} checked={checked} onChange={onSelect} />
      <span className={styles.label}>{label}</span>
      {hint && <span className={styles.hint}>{hint}</span>}
    </label>
  );
}
