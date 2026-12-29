"use client";

import { LanguageSetting } from "@/components/language-setting";
import { useDevice } from "@/lib/device/use-device";
import { useI18n } from "@/lib/i18n/client";
import { PasswordSettings } from "./password-settings";
import { ShareSettings } from "./share-settings";
import styles from "./settings.module.css";
import { StorageSettings } from "./storage-settings";

export function Settings() {
  const { t } = useI18n();
  const state = useDevice();
  return (
    <div className={styles.page}>
      <ShareSettings {...state} />
      {state.share && !state.share.needsLogin && <PasswordSettings share={state.share} />}
      <StorageSettings {...state} />
      <section aria-labelledby="language">
        <div className="section-head">
          <h2 id="language">{t.settings.language}</h2>
        </div>
        <LanguageSetting />
        <p className="soft small">{t.settings.languageHint}</p>
      </section>
    </div>
  );
}
