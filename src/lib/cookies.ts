import { LOCALE_COOKIE, type Locale } from "./i18n/config";

/** The browser's time zone, so the server knows which day it is for the person. */
export const TIME_ZONE_COOKIE = "tz";

const YEAR = 60 * 60 * 24 * 365;

function writeCookie(name: string, value: string | null) {
  document.cookie = `${name}=${value ? encodeURIComponent(value) : ""}; path=/; max-age=${value ? YEAR : 0}; samesite=lax`;
}

export function readCookie(name: string): string | undefined {
  const pair = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return pair && decodeURIComponent(pair.slice(name.length + 1));
}

/** Null goes back to following the device. */
export const writeLocaleCookie = (locale: Locale | null) => writeCookie(LOCALE_COOKIE, locale);

/** Returns true when the time zone was new or had changed. */
export function syncTimeZoneCookie(): boolean {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!timeZone || readCookie(TIME_ZONE_COOKIE) === timeZone) return false;
  writeCookie(TIME_ZONE_COOKIE, timeZone);
  return true;
}
