"use client";

import { useI18n } from "@/lib/i18n/client";

export default function AppError({ retry }: { error: Error; retry: () => void }) {
  const { t } = useI18n();
  return (
    <div className="wrap narrow page" role="alert">
      <h1>{t.error.title}</h1>
      <p className="soft" style={{ marginBlock: "8px 24px" }}>
        {t.error.hint}
      </p>
      <button type="button" className="button primary" onClick={retry}>
        {t.error.retry}
      </button>
    </div>
  );
}
