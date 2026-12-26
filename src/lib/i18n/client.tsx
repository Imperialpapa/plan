"use client";

import { createContext, type ReactNode, use } from "react";
import { getI18nFor, type I18n, type Locale } from ".";

const LocaleContext = createContext<Locale>("en");

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

/** Words and formats for Client Components. */
export const useI18n = (): I18n => getI18nFor(use(LocaleContext));
