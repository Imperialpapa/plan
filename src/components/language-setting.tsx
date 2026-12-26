"use client";

import { pickLanguage, readCookie } from "@/lib/cookies";
import { isLocale, LOCALE_COOKIE, LOCALES } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/client";
import styles from "./language-setting.module.css";
import { LANGUAGE_NAMES } from "./locale-switch";

/** Renders in the browser only, because the choice is kept there. */
export function LanguageSetting() {
  const { t } = useI18n();
  const cookie = readCookie(LOCALE_COOKIE);
  const picked = isLocale(cookie) ? cookie : null;
  return (
    <div role="group" aria-label={t.language.label} className={styles.options}>
      {[null, ...LOCALES].map((option) => (
        <button
          key={option ?? "device"}
          type="button"
          className="button"
          lang={option ?? undefined}
          aria-pressed={option === picked}
          onClick={() => option !== picked && pickLanguage(option)}
        >
          {option ? LANGUAGE_NAMES[option] : t.language.device}
        </button>
      ))}
    </div>
  );
}
