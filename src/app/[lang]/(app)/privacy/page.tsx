import type { Metadata } from "next";
import { getI18n } from "@/lib/i18n/server";
import { PolicyEn } from "./en";
import { PolicyKo } from "./ko";
import styles from "./privacy.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.common.privacy };
}

export default async function PrivacyPage() {
  const { locale, t } = await getI18n();
  return (
    <article className={`wrap narrow page ${styles.policy}`}>
      <h1>{t.common.privacy}</h1>
      {locale === "ko" ? <PolicyKo /> : <PolicyEn />}
    </article>
  );
}
