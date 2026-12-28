import { type NextRequest, NextResponse } from "next/server";
import { LOCALE_COOKIE, resolveLocale } from "@/lib/i18n/config";
import { BUILD_HEADER } from "@/lib/offline/screens";

/**
 * Pages live under app/[lang], but the language never shows in the address:
 * every request is answered with the page in the visitor's language, which is
 * the one they picked or, until they pick one, the one their device asks for.
 */
export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  const locale = resolveLocale(
    request.cookies.get(LOCALE_COOKIE)?.value,
    request.headers.get("accept-language"),
  );
  url.pathname = `/${locale}${url.pathname === "/" ? "" : url.pathname}`;
  return NextResponse.rewrite(url, {
    headers: { "Content-Language": locale, [BUILD_HEADER]: process.env.BUILT_AT ?? "" },
  });
}

export const config = {
  // Everything except the API, Next.js internals and files with an extension.
  matcher: "/((?!api/|_next/|.*\\..*).*)",
};
