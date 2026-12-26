import { lang } from "next/root-params";
import { isLocale } from "./config";
import { getI18nFor, type I18n } from ".";

/** Words and formats for the page being rendered. For Server Components. */
export async function getI18n(): Promise<I18n> {
  const locale = await lang();
  return getI18nFor(isLocale(locale) ? locale : "en");
}
