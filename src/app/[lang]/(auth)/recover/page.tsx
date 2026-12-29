import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { RecoverForm } from "@/components/recover-form";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.recovery.useTitle };
}

export default function RecoverPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RecoverForm />
    </Suspense>
  );
}
