"use client";

import { pickLanguage } from "@/lib/auth-client";
import { LOCALES, type Locale } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/client";
import styles from "./locale-switch.module.css";

/** Each language is written in itself, so people can find theirs. */
export const LANGUAGE_NAMES: Record<Locale, string> = { ko: "한국어", en: "English" };

export function LocaleSwitch({ isSignedIn }: { isSignedIn: boolean }) {
  const { locale, t } = useI18n();
  return (
    <div role="group" aria-label={t.language.label} className={styles.switch}>
      {LOCALES.map((option) => (
        <button
          key={option}
          type="button"
          lang={option}
          aria-pressed={option === locale}
          onClick={() => option !== locale && pickLanguage(option, isSignedIn)}
        >
          {LANGUAGE_NAMES[option]}
        </button>
      ))}
    </div>
  );
}
