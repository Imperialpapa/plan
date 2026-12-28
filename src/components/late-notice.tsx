"use client";

import { useI18n } from "@/lib/i18n/client";

/** Takes the place of the grey blocks when the app doesn't start. Hidden until lib/opening.ts shows it. */
export function LateNotice({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  return (
    <div className={`late ${className}`} role="alert" hidden>
      <h2>{t.error.title}</h2>
      <p className="soft" style={{ marginBlock: "8px 24px" }}>
        {t.error.late}
      </p>
      <button type="button" className="button primary">
        {t.error.retry}
      </button>
    </div>
  );
}
