export const LOCALES = ["ko", "en"] as const;
export type Locale = (typeof LOCALES)[number];

/** Holds the language the person picked. Absent while they follow their device. */
export const LOCALE_COOKIE = "locale";

export const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale);

/**
 * The best supported language for an Accept-Language header, which browsers
 * fill in from the device or browser language setting. People whose language
 * is not supported get English.
 */
export function localeFromHeader(header: string | null | undefined): Locale {
  if (!header) return "ko";
  const wanted = header
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().toLowerCase().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { language: tag.split("-")[0], q: q ? Number(q.slice(2)) || 0 : 1 };
    })
    .filter((w) => w.q > 0)
    .sort((a, b) => b.q - a.q);
  return wanted.map((w) => w.language).find(isLocale) ?? "en";
}

/** A picked language always wins over the device setting. */
export const resolveLocale = (picked: string | undefined, header: string | null | undefined): Locale =>
  isLocale(picked) ? picked : localeFromHeader(header);
