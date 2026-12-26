"use client";

import { useTransition } from "react";
import { useI18n } from "@/lib/i18n/client";
import { ShareError } from "@/lib/share/api";
import { notify } from "./notices";

/** Runs something that takes a moment and, if it fails, says so instead of breaking the page. */
export function useAction() {
  const { t } = useI18n();
  const [isPending, startTransition] = useTransition();

  const run = (action: () => Promise<unknown>) =>
    startTransition(async () => {
      try {
        await action();
      } catch (error) {
        notify(error instanceof ShareError ? t.problem[error.reason] : t.common.failed);
      }
    });

  return { isPending, run };
}
