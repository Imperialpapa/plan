"use client";

import { useI18n } from "@/lib/i18n/client";
import { useCanRecover } from "@/lib/share/offered";
import { NamedList } from "./named-list";

/** What someone can do who forgot the password, best first. `canMail` tells whether the app can send mail. */
export function ForgotWays({ canMail }: { canMail: boolean }) {
  const { device, link, mail, nothing } = useI18n().t.auth.forgot;
  return <NamedList items={useCanRecover() ? [device, link, canMail ? mail : nothing] : [device, nothing]} />;
}
