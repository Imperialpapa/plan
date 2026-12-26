"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { syncTimeZoneCookie } from "@/lib/cookies";

/**
 * Keeps the server's idea of "today" in step with the person's: tells it the
 * time zone, and refreshes a page that was left open past midnight.
 */
export function ClockSync() {
  const router = useRouter();

  useEffect(() => {
    if (syncTimeZoneCookie()) router.refresh();

    let shownDay = new Date().toDateString();
    const onReturn = () => {
      const day = new Date().toDateString();
      if (document.visibilityState !== "visible" || day === shownDay) return;
      shownDay = day;
      syncTimeZoneCookie();
      router.refresh();
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [router]);

  return null;
}
