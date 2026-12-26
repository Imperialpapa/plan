"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n/client";
import styles from "./goal-missing.module.css";

export function GoalMissing() {
  const { t } = useI18n();
  return (
    <div className={styles.missing}>
      <h2>{t.goal.missing}</h2>
      <p className="soft">{t.goal.missingHint}</p>
      <Link href="/plans" className="button">
        {t.nav.plans}
      </Link>
    </div>
  );
}
