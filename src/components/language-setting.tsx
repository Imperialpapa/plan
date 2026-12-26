"use client";

import { pickLanguage } from "@/lib/auth-client";
import { LOCALES, type Locale } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/client";
import styles from "./language-setting.module.css";
import { LANGUAGE_NAMES } from "./locale-switch";

/** `picked` is null while the person follows their device. */
export function LanguageSetting({ picked }: { picked: Locale | null }) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={t.language.label} className={styles.options}>
      {[null, ...LOCALES].map((option) => (
        <button
          key={option ?? "device"}
          type="button"
          className="button"
          lang={option ?? undefined}
          aria-pressed={option === picked}
          onClick={() => option !== picked && pickLanguage(option, true)}
        >
          {option ? LANGUAGE_NAMES[option] : t.language.device}
        </button>
      ))}
    </div>
  );
}
