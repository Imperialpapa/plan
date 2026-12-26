import type { ReactNode } from "react";
import styles from "./privacy.module.css";

/**
 * Who runs the app and how to reach them. The policy stays marked as a draft
 * until both are filled in.
 */
export const OPERATOR: { name: string; email: string; effectiveFrom: string } | null = null;

/** Terms on the left, what applies to them on the right. */
export function Facts({ rows }: { rows: [term: string, facts: ReactNode][] }) {
  return (
    <dl className={styles.facts}>
      {rows.map(([term, facts]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{facts}</dd>
        </div>
      ))}
    </dl>
  );
}
