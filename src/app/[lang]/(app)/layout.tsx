import { Suspense } from "react";
import { Brand } from "@/components/brand";
import { Footer } from "@/components/footer";
import { LocaleSwitch } from "@/components/locale-switch";
import { Nav, NavList } from "@/components/nav";
import { getI18n } from "@/lib/i18n/server";
import styles from "./layout.module.css";

/** The plans are on the device, so these pages are the same for everyone and made ahead of time. */
export const ensureStatic = "navigation";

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
        <LocaleSwitch />
      </header>
      <main id="main">{children}</main>
      <div className={styles.foot}>
        <Footer />
      </div>
    </>
  );
}
