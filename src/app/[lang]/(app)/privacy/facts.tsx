import type { ReactNode } from "react";
import styles from "./privacy.module.css";

/** Who runs the app and how to reach them. */
export const OPERATOR = { name: "Jackie Kim", email: "raphael70kim@gmail.com" };

/**
 * The day this version of the policy takes effect. Every change to the text needs a new one, and a line in section 15.
 * What is new in this one starts on the same day, see lib/share/offered.
 */
export const EFFECTIVE_FROM = { ko: "2026년 12월 30일", en: "30 December 2026" };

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
