import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <main className="wrap narrow page">
      <h1>{t.error.notFound}</h1>
      <p className="soft" style={{ marginBlock: "8px 24px" }}>
        {t.error.notFoundHint}
      </p>
      <Link href="/" className="button primary">
        {t.error.home}
      </Link>
    </main>
  );
}
