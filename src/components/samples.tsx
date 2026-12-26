"use client";

import { useI18n } from "@/lib/i18n/client";
import { Ruler } from "./ruler";
import styles from "./samples.module.css";

/** Two made-up goals that show a newcomer how to read the rulers. */
export function Samples() {
  const { t } = useI18n();
  const { books, run } = t.notes.samples;
  return (
    <section aria-labelledby="samples" className={styles.samples}>
      <h2 id="samples">{t.notes.sampleTitle}</h2>
      <Sample {...books} value={9 / 24} now={7 / 12} />
      <Sample {...run} value={0.72} now={0.6} />
      <p className="soft small">{t.notes.sampleNow}</p>
    </section>
  );
}

type SampleProps = { title: string; amount: string; status: string; value: number; now: number };

function Sample({ title, amount, status, value, now }: SampleProps) {
  return (
    <div className={styles.goal}>
      <h3>{title}</h3>
      <span>{amount}</span>
      <Ruler value={value} now={now} parts={12} tallEvery={3} label={status} />
      <p className="small">{status}</p>
    </div>
  );
}
