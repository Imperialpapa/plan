"use client";

import { useEffect } from "react";

/** Starts the worker that keeps the app's screens on the device. */
export function KeptScreens() {
  useEffect(() => {
    // In development the screens change all the time.
    if (process.env.NODE_ENV === "development" || !("serviceWorker" in navigator)) return;
    const start = () =>
      navigator.serviceWorker
        .register(new URL("../lib/offline/worker.ts", import.meta.url), { scope: "/", updateViaCache: "none" })
        // Some browsers don't allow it, for example in private windows. The app works without it.
        .catch(() => undefined);

    // What the page itself needs comes first.
    if (document.readyState === "complete") void start();
    else window.addEventListener("load", start, { once: true });
    return () => window.removeEventListener("load", start);
  }, []);
  return null;
}
