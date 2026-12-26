import { Brand } from "@/components/brand";
import { Footer } from "@/components/footer";
import { LocaleSwitch } from "@/components/locale-switch";
import { getI18n } from "@/lib/i18n/server";
import styles from "./auth.module.css";

export const ensureStatic = "navigation";

/** Explains what an account is for, above the form that makes or opens one. */
export default async function AuthLayout({ children }: LayoutProps<"/[lang]">) {
  const { t } = await getI18n();
  const words = t.auth;
  return (
    <>
      <header className={styles.band}>
        <div className={`wrap ${styles.bar}`}>
          <Brand name={t.appName} href="/" />
          <LocaleSwitch />
        </div>
        <div className={`wrap ${styles.intro}`}>
          <h1>{words.headline}</h1>
          <p>{words.intro}</p>
        </div>
      </header>
      <main className={`wrap ${styles.columns}`}>{children}</main>
      <Footer />
    </>
  );
}
