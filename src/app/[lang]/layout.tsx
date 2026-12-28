import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, IBM_Plex_Sans_KR } from "next/font/google";
import { notFound } from "next/navigation";
import { lang } from "next/root-params";
import { KeptScreens } from "@/components/kept-screens";
import { Notices } from "@/components/notices";
import { Sharing } from "@/components/sharing";
import { LocaleProvider } from "@/lib/i18n/client";
import { isLocale, LOCALES } from "@/lib/i18n/config";
import { getI18n } from "@/lib/i18n/server";
import { watchOpening } from "@/lib/opening";
import "./globals.css";

// Korean comes in hundreds of small files. The browser fetches the ones a page
// needs; preloading would make every page fetch almost all of them.
const sans = IBM_Plex_Sans_KR({
  weight: ["400", "500", "700"],
  preload: false,
  variable: "--font-sans",
});
const numerals = Barlow_Condensed({
  weight: ["500", "600"],
  subsets: ["latin"],
  variable: "--font-numerals",
});

export const generateStaticParams = () => LOCALES.map((locale) => ({ lang: locale }));

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: { default: `${t.appName}, ${t.tagline}`, template: `%s | ${t.appName}` },
    description: t.description,
    applicationName: t.appName,
    appleWebApp: { capable: true, title: t.appName },
    icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
  };
}

export const viewport: Viewport = { themeColor: "#ffcd2e", viewportFit: "cover" };

/** In development a page can take long without anything being wrong. */
const OPENING = process.env.NODE_ENV === "production" ? `(${watchOpening})()` : "";

export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const locale = await lang();
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale} className={`${sans.variable} ${numerals.variable}`}>
      <head>
        {/* React puts the styles above this. A module that is async doesn't wait for them. */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: OPENING }} />
      </head>
      <body>
        <LocaleProvider locale={locale}>
          {children}
          <Notices />
        </LocaleProvider>
        <Sharing />
        <KeptScreens />
      </body>
    </html>
  );
}
