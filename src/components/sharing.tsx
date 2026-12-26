"use client";

import { useEffect } from "react";
import { forgetOldPlans, mayHaveOldPlans } from "@/lib/cookies";
import { getState, load } from "@/lib/device/store";
import { moveOldPlans } from "@/lib/share/account";
import { startSharing } from "@/lib/share/sync";

/** Keeps this device in step with the person's other ones for as long as the app is open. */
export function Sharing() {
  useEffect(startSharing, []);
  useEffect(() => {
    // Without a connection it is tried again the next time the app opens.
    if (mayHaveOldPlans()) findOldPlans().catch(() => undefined);
  }, []);
  return null;
}

/** The first time the app opens on a device that used it when the plans were still on the server. */
async function findOldPlans() {
  await load();
  if (!getState()?.share) await moveOldPlans();
  forgetOldPlans();
}
