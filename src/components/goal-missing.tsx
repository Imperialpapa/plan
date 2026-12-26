import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";

export async function GoalMissing() {
  const { t } = await getI18n();
  return (
    <div>
      <h2>{t.goal.missing}</h2>
      <p className="soft" style={{ marginBlock: "4px 20px" }}>
        {t.goal.missingHint}
      </p>
      <Link href="/plans" className="button">
        {t.nav.plans}
      </Link>
    </div>
  );
}
