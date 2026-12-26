import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";
import { LOCALE_COOKIE, resolveLocale } from "@/lib/i18n/config";

const AUTH_PATHS = ["/login", "/signup"];

/**
 * Pages live under app/[lang], but the language never shows in the address:
 * every request is answered with the page in the visitor's language, which is
 * the one they picked or, until they pick one, the one their device asks for.
 */
export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();

  // Only a shortcut that spares signed-out visitors a flash of the app. Each
  // page and action checks the session itself.
  if (!AUTH_PATHS.includes(url.pathname) && !getSessionCookie(request)) {
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const locale = resolveLocale(
    request.cookies.get(LOCALE_COOKIE)?.value,
    request.headers.get("accept-language"),
  );
  url.pathname = `/${locale}${url.pathname === "/" ? "" : url.pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  // Everything except the API, Next.js internals and files with an extension.
  matcher: "/((?!api/|_next/|.*\\..*).*)",
};
