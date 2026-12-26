import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getI18n } from "@/lib/i18n/server";
import { GoalDetail } from "./goal";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.nav.plans };
}

export default function GoalPage() {
  return (
    <div className="wrap narrow page">
      <Suspense fallback={<PageSkeleton />}>
        <GoalDetail />
      </Suspense>
    </div>
  );
}
