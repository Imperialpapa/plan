import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getI18nFor } from "@/lib/i18n";
import { localeFromHeader } from "@/lib/i18n/config";

/** Lets people install the app on a phone or computer, in their own language. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const locale = localeFromHeader((await headers()).get("accept-language"));
  const { t } = getI18nFor(locale);
  return {
    id: "/",
    lang: locale,
    name: `${t.appName}, ${t.tagline}`,
    short_name: t.appName,
    description: t.description,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffcd2e",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
