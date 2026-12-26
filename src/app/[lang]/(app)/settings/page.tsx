import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getI18n } from "@/lib/i18n/server";
import { Settings } from "./settings";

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
