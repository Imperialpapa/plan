"use client";

import { useEffect } from "react";

/** Starts the worker that keeps the app's screens on the device. */
export function KeptScreens() {
  useEffect(() => {
    // In development the screens change all the time.
    if (process.env.NODE_ENV === "development" || !("serviceWorker" in navigator)) return;
    const start = () => {
      stop();
      navigator.serviceWorker
        .register(new URL("../lib/offline/worker.ts", import.meta.url), { scope: "/", updateViaCache: "none" })
        // Some browsers don't allow it, for example in private windows. The app works without it.
        .catch(() => undefined);
    };
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener("load", start);
    };

    // What the page itself needs comes first. But if some of it never arrives, the screens are needed all the more.
    const timer = setTimeout(start, document.readyState === "complete" ? 0 : 5000);
    window.addEventListener("load", start);
    return stop;
  }, []);
  return null;
}
