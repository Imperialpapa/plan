import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { Ruler } from "@/components/ruler";
import { getI18n } from "@/lib/i18n/server";
import { getSession } from "@/lib/session";
import styles from "./auth.module.css";

export default async function AuthLayout({ children }: LayoutProps<"/[lang]">) {
  const { t } = await getI18n();
  const { books, run } = t.auth.samples;
  return (
    <>
      <header className={styles.band}>
        <div className={`wrap ${styles.bar}`}>
          <Brand name={t.appName} href="/login" />
          <LocaleSwitch isSignedIn={false} />
        </div>
        <div className={`wrap ${styles.intro}`}>
          <h1>{t.auth.headline}</h1>
          <p>{t.auth.intro}</p>
        </div>
      </header>
      <main className={`wrap ${styles.columns}`}>
        {children}
        <section aria-labelledby="sample" className={styles.sample}>
          <h2 id="sample">{t.auth.sampleTitle}</h2>
          <Sample {...books} value={9 / 24} now={7 / 12} />
          <Sample {...run} value={0.72} now={0.6} />
          <p className="soft small">{t.auth.sampleNow}</p>
        </section>
      </main>
      <Suspense>
        <SkipIfSignedIn />
      </Suspense>
    </>
  );
}

type SampleProps = { title: string; amount: string; status: string; value: number; now: number };

function Sample({ title, amount, status, value, now }: SampleProps) {
  return (
    <div className={styles.sampleGoal}>
      <h3>{title}</h3>
      <span>{amount}</span>
      <Ruler value={value} now={now} parts={12} tallEvery={3} label={status} />
      <p className="small">{status}</p>
    </div>
  );
}

async function SkipIfSignedIn() {
  if (await getSession()) redirect("/");
  return null;
}
