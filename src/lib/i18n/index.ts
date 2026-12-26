import type { Locale } from "./config";
import { en } from "./en";
import { type Format, getFormat } from "./format";
import { type Dictionary, ko } from "./ko";

export type { Dictionary, Format, Locale };

export type I18n = { locale: Locale; t: Dictionary; fmt: Format };

const dictionaries: Record<Locale, Dictionary> = { ko, en };

export const getI18nFor = (locale: Locale): I18n => ({
  locale,
  t: dictionaries[locale],
  fmt: getFormat(locale),
});
