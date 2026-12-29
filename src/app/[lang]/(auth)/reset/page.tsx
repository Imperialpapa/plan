import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { ResetForm } from "@/components/reset-form";
import { getI18n } from "@/lib/i18n/server";
import { canSendMail } from "@/lib/mail";
import { ForgotFacts } from "../account-facts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.reset.title };
}

export default function ResetPage() {
  return (
    <>
      <Suspense fallback={<PageSkeleton />}>
        <ResetForm canMail={canSendMail()} />
      </Suspense>
      <ForgotFacts />
    </>
  );
}
