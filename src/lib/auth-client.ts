import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { writeLocaleCookie } from "./cookies";
import type { Locale } from "./i18n/config";

export const authClient = createAuthClient({
  plugins: [inferAdditionalFields({ user: { locale: { type: "string", required: false } } })],
});

/**
 * Opens a page with a full load. For when the person signed in changes, so
 * nothing from the previous account stays in the browser's memory.
 */
export const openFresh = (path: "/" | "/login" | "/signup") => window.location.assign(path);

/**
 * Remembers the language on this device and, for signed-in people, on their
 * account, so a new device starts in the same one. The page is reloaded
 * because every word on it changes.
 */
export async function pickLanguage(locale: Locale | null, isSignedIn: boolean) {
  writeLocaleCookie(locale);
  if (isSignedIn) await authClient.updateUser({ locale }).catch(() => undefined);
  window.location.reload();
}
