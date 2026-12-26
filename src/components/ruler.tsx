import type { CSSProperties } from "react";
import styles from "./ruler.module.css";

type RulerProps = {
  /** 0–1: how much is done. Leave out for goals with no halfway point. */
  value?: number;
  /** 0–1: where the red line stands. Leave out once the goal is settled. */
  now?: number;
  /** How many equal parts the period is divided into: months, days or weeks. */
  parts: number;
  /** Every nth tick is a tall one. */
  tallEvery: number;
  isDone?: boolean;
  /** Read out instead of the drawing. */
  label: string;
};

/**
 * A goal drawn as a ruler. The dark bar is what is done and the red line is
 * where the plan says it should be, so the gap between them is how far
 * behind the goal is.
 */
export function Ruler({ value, now, parts, tallEvery, isDone = false, label }: RulerProps) {
  const filled = isDone ? 1 : (value ?? 0);
  const style = {
    "--value": filled,
    "--now": now ?? 0,
    "--parts": parts,
    "--tall": tallEvery,
  } as CSSProperties;
  return (
    <div role="img" aria-label={label} className={styles.ruler} style={style} data-done={isDone || undefined}>
      <span className={styles.ticks} />
      <span className={styles.track}>
        {value !== undefined && now !== undefined && now > filled && <span className={styles.gap} />}
        <span className={styles.fill} />
      </span>
      {now !== undefined && !isDone && <span className={styles.now} />}
    </div>
  );
}
