"use client";

import { useI18n } from "@/lib/i18n/client";

export default function AppError() {
  const { t } = useI18n();
  return (
    <div className="wrap narrow page" role="alert">
      <h1>{t.error.title}</h1>
      <p className="soft" style={{ marginBlock: "8px 24px" }}>
        {t.error.hint}
      </p>
      {/* Starts over completely, because the storage is only opened once. */}
      <button type="button" className="button primary" onClick={() => window.location.reload()}>
        {t.error.retry}
      </button>
    </div>
  );
}
