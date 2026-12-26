"use client";

import { authClient, openFresh } from "@/lib/auth-client";
import { useI18n } from "@/lib/i18n/client";
import { ActionButton } from "./action-button";

export function LogoutButton() {
  const { t } = useI18n();
  async function logOut() {
    const { error } = await authClient.signOut();
    if (error) throw new Error(error.message);
    openFresh("/login");
  }
  return (
    <ActionButton action={logOut} className="button">
      {t.settings.logout}
    </ActionButton>
  );
}
