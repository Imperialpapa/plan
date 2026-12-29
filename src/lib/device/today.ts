import { useSyncExternalStore } from "react";

const pad = (n: number) => String(n).padStart(2, "0");

/** The calendar date it is right now on this device. */
export function getToday(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Looks at the clock now and then, so a page left open moves on to the next day. */
export function watchClock(check: () => void) {
  const timer = setInterval(check, 30_000);
  document.addEventListener("visibilitychange", check);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", check);
  };
}

export const useToday = () => useSyncExternalStore(watchClock, getToday, getToday);
