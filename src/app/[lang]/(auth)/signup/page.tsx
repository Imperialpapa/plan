import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { PageSkeleton } from "@/components/page-skeleton";
import { getI18n } from "@/lib/i18n/server";
import { AccountFacts } from "../account-facts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.auth.signupTitle };
}

export default function SignupPage() {
  return (
    <>
      <Suspense fallback={<PageSkeleton />}>
        <AuthForm mode="signup" />
      </Suspense>
      <AccountFacts />
    </>
  );
}
