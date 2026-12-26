import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.oldAccount.title };
}

export default function MovePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AuthForm mode="old" />
    </Suspense>
  );
}
