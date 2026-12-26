import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getI18n } from "@/lib/i18n/server";
import { Review } from "./review";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.review.title };
}

export default async function ReviewPage() {
  const { t } = await getI18n();
  return (
    <div className="wrap page">
      <h1 style={{ marginBottom: 28 }}>{t.review.title}</h1>
      <Suspense fallback={<PageSkeleton />}>
        <Review />
      </Suspense>
    </div>
  );
}
