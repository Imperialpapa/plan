import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getI18n } from "@/lib/i18n/server";
import { Plans } from "./plans";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.nav.plans };
}

export default function PlansPage() {
  return (
    <div className="wrap page">
      <Suspense fallback={<PageSkeleton />}>
        <Plans />
      </Suspense>
    </div>
  );
}
