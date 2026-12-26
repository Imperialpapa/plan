"use client";

import { unstable_rethrow } from "next/navigation";
import { useTransition } from "react";
import { useI18n } from "@/lib/i18n/client";
import { notify } from "./notices";

/** Runs a server action and, if it can't be reached, says so instead of breaking the page. */
export function useAction() {
  const { t } = useI18n();
  const [isPending, startTransition] = useTransition();

  const run = (action: () => Promise<unknown>) =>
    startTransition(async () => {
      try {
        await action();
      } catch (error) {
        unstable_rethrow(error);
        notify(t.common.failed);
      }
    });

  return { isPending, run };
}
