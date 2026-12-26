import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { DeleteAccount } from "@/components/delete-account";
import { LanguageSetting } from "@/components/language-setting";
import { LogoutButton } from "@/components/logout-button";
import { PageSkeleton } from "@/components/page-skeleton";
import { isLocale, LOCALE_COOKIE } from "@/lib/i18n/config";
import { getI18n } from "@/lib/i18n/server";
import { requireUser } from "@/lib/session";
import styles from "./settings.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.settings.title };
}

export default async function SettingsPage() {
  const { t } = await getI18n();
  return (
    <div className="wrap narrow page">
      <h1 style={{ marginBottom: 28 }}>{t.settings.title}</h1>
      <Suspense fallback={<PageSkeleton />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  const [{ t }, user, jar] = await Promise.all([getI18n(), requireUser(), cookies()]);
  const picked = jar.get(LOCALE_COOKIE)?.value;
  return (
    <div className={styles.page}>
      <section aria-labelledby="language">
        <div className="section-head">
          <h2 id="language">{t.settings.language}</h2>
        </div>
        <LanguageSetting picked={isLocale(picked) ? picked : null} />
        <p className="soft small">{t.settings.languageHint}</p>
      </section>
      <section aria-labelledby="account">
        <div className="section-head">
          <h2 id="account">{t.settings.account}</h2>
        </div>
        <p>
          <strong>{user.name}</strong>
          <br />
          {user.email}
        </p>
        <LogoutButton />
      </section>
      <section aria-labelledby="remove">
        <div className="section-head">
          <h2 id="remove">{t.settings.remove}</h2>
        </div>
        <p>{t.settings.removeHint}</p>
        <DeleteAccount />
      </section>
    </div>
  );
}
