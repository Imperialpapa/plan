import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getI18n } from "@/lib/i18n/server";
import { NewGoal } from "./new";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.form.newTitle };
}

export default async function NewGoalPage() {
  const { t } = await getI18n();
  return (
    <div className="wrap narrow page">
      <h1 style={{ marginBottom: 28 }}>{t.form.newTitle}</h1>
      <Suspense fallback={<PageSkeleton />}>
        <NewGoal />
      </Suspense>
    </div>
  );
}
