import { LOCALE_COOKIE, type Locale } from "./i18n/config";

const YEAR = 60 * 60 * 24 * 365;

function writeCookie(name: string, value: string | null) {
  document.cookie = `${name}=${value ? encodeURIComponent(value) : ""}; path=/; max-age=${value ? YEAR : 0}; samesite=lax`;
}

export function readCookie(name: string): string | undefined {
  const pair = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return pair && decodeURIComponent(pair.slice(name.length + 1));
}

/**
 * Remembers the language on this device. Null goes back to following it. The
 * page is reloaded because every word on it changes.
 */
export function pickLanguage(locale: Locale | null) {
  writeCookie(LOCALE_COOKIE, locale);
  window.location.reload();
}

/** Set by the app back when it kept the plans on the server, so it marks devices that may have some there. */
const OLD_COOKIE = "tz";
export const mayHaveOldPlans = () => readCookie(OLD_COOKIE) !== undefined;
export const forgetOldPlans = () => writeCookie(OLD_COOKIE, null);
