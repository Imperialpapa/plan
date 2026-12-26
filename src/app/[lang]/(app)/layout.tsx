import { Suspense } from "react";
import { Brand } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { Nav, NavList } from "@/components/nav";
import { getI18n } from "@/lib/i18n/server";
import styles from "./layout.module.css";

export default async function AppLayout({ children }: LayoutProps<"/[lang]">) {
  const { t } = await getI18n();
  return (
    <>
      <a href="#main" className="skip-link">
        {t.nav.skip}
      </a>
      <header className={`wrap ${styles.header}`}>
        <Brand name={t.appName} href="/" />
        <Suspense fallback={<NavList />}>
          <Nav />
        </Suspense>
        <LocaleSwitch isSignedIn />
      </header>
      <main id="main" className={styles.main}>
        {children}
      </main>
    </>
  );
}
