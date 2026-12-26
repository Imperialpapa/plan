/**
 * Safari may delete what a site stored once the person hasn't opened it for a
 * week. An app on the home screen is spared, but has a storage of its own.
 * Null in other browsers and in the installed app.
 */
export function getSafari(): "phone" | "computer" | null {
  if (!navigator.vendor.startsWith("Apple") || matchMedia("(display-mode: standalone)").matches) return null;
  return "standalone" in navigator ? "phone" : "computer";
}
