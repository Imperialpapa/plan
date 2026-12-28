/// <reference lib="webworker" />
/**
 * Keeps the app's screens on the device, so that it opens at once, whatever the
 * connection does. The screens are the same for everyone. Plans are not in
 * them, and requests to the API don't pass through here.
 */
import { LOCALE_COOKIE, LOCALES, type Locale, resolveLocale } from "../i18n/config";
import { BUILD_HEADER, SCREENS } from "./screens";

declare const self: ServiceWorkerGlobalScope;

/** One per build. The name also makes this file differ between builds, which is how browsers notice a new one. */
const KEPT = `screens-${process.env.BUILT_AT}`;
/** Stays when a new build comes. */
const FONTS = "fonts";

/** How long the server has to answer before the kept screen is shown instead. */
const PATIENCE_MS = 2000;

const keyOf = (locale: string | null, path: string, part = "") => `/${locale}${path}?${part}`;
/** Set in proxy.ts. */
const languageOf = (answer: Response) => answer.headers.get("Content-Language");

/** If the browser can't look it up, it counts as not kept and the server is asked. */
const find = (key: RequestInfo, cacheName?: string) => caches.match(key, { cacheName }).catch(() => undefined);
const put = async (cacheName: string, key: RequestInfo, answer: Response) =>
  (await caches.open(cacheName)).put(key, answer);

/* ---- A new build ---- */

self.addEventListener("install", (event) => event.waitUntil(keepAll().then(() => self.skipWaiting())));
self.addEventListener("activate", (event) => event.waitUntil(dropOld().then(() => self.clients.claim())));

/** All or nothing: when one is missing, the browser tries again the next time the app opens. */
async function keepAll() {
  const files = await Promise.all(LOCALES.flatMap((locale) => SCREENS.map((path) => keep(locale, path))));
  await Promise.all([...new Set(files.flat())].map(async (file) => put(KEPT, file, await get(file))));
}

/**
 * Sends no cookies. Then the browser uses another connection than the page's
 * own, which may be stuck. And the server chooses the language by the header,
 * whatever was picked.
 */
async function get(address: string, more?: RequestInit): Promise<Response> {
  const answer = await fetch(address, { ...more, credentials: "omit" });
  if (!answer.ok) throw new Error(`${answer.status} for ${address}`);
  return answer;
}

/** Keeps one screen and returns the scripts, styles and fonts it names. */
async function keep(locale: Locale, path: string): Promise<string[]> {
  const answer = await get(path, { headers: { "Accept-Language": locale }, cache: "no-store" });
  // While a new build is being published, another one may still answer.
  if (languageOf(answer) !== locale || answer.headers.get(BUILD_HEADER) !== process.env.BUILT_AT) {
    throw new Error(`Not the ${locale} screen of this build at ${path}`);
  }
  const html = await answer.text();
  // A new response has no address of its own, so it takes the one that is asked for, with what follows the "?".
  await put(KEPT, keyOf(locale, path), new Response(html, { headers: answer.headers }));
  return html.match(/\/_next\/static\/[^"'\\\s<>]+\.(?:js|css|woff2)\b[^"'\\\s<>]*/g) ?? [];
}

async function dropOld() {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name !== KEPT && name !== FONTS).map((name) => caches.delete(name)));
}

/* ---- Answering ---- */

self.addEventListener("fetch", (event) => {
  const { method, url } = event.request;
  const { origin, pathname } = new URL(url);
  // After a failure, the router waits with everything until a HEAD request is answered.
  if (origin !== self.location.origin || (method !== "GET" && method !== "HEAD")) return;
  if (SCREENS.includes(pathname)) event.respondWith(screen(event, pathname));
  else if (pathname.startsWith("/_next/static/")) event.respondWith(file(event));
});

/** Whether the server is keeping us waiting. Until it answers again, nothing waits for it. */
let isStuck = false;

/**
 * The app opens with the kept screen, without waiting for anything. Each time,
 * the browser also looks for a new build, which then shows the next time. For
 * the rest the server comes first: when the person reloads the page, for
 * example, a new version shows at once.
 */
async function screen(event: FetchEvent, path: string): Promise<Response> {
  const { request } = event;
  const isReload = request.cache === "no-cache" || request.cache === "reload";
  // Not every browser tells which language was picked. There the server has to choose.
  if (request.mode === "navigate" && !isReload && self.cookieStore) {
    const kept = await find(keyOf(await language(), path), KEPT);
    if (kept) return kept;
  }

  // To go from one screen to another, the router asks for the parts that differ.
  const part = request.headers.get("Next-Router-Segment-Prefetch") ?? "";
  const asked = ask(request);
  const answer = await Promise.race([asked.catch(() => null), wait(isStuck ? 0 : PATIENCE_MS)]);
  isStuck = answer === LATE;
  if (answer && answer !== LATE && (answer.ok || answer.type === "opaqueredirect")) {
    if (part) event.waitUntil(put(KEPT, keyOf(languageOf(answer), path, part), answer.clone()));
    return answer;
  }

  const locale = await language();
  const whole = await find(keyOf(locale, path), KEPT);
  if (!whole) return asked;
  if (request.mode === "navigate") return whole;
  // On an error the router opens the whole screen instead.
  return (part && (await find(keyOf(locale, path, part), KEPT))) || new Response(null, { status: 503 });
}

/** Resolves when the answer has arrived in full, because a connection can also stop halfway. */
async function ask(request: Request): Promise<Response> {
  const answer = await fetch(request);
  await answer.clone().arrayBuffer();
  isStuck = false;
  return answer;
}

const LATE = "late";
const wait = (ms: number) => new Promise<typeof LATE>((resolve) => setTimeout(resolve, ms, LATE));

/** Chosen the way the server does it in proxy.ts. */
async function language(): Promise<Locale> {
  const picked = await self.cookieStore?.get(LOCALE_COOKIE).catch(() => null);
  return resolveLocale(picked?.value, navigator.languages.join());
}

/** Files are named after their contents, so a kept one is never out of date. */
async function file(event: FetchEvent): Promise<Response> {
  const kept = await find(event.request);
  if (kept) return kept;
  const answer = await fetch(event.request);
  // Korean comes in hundreds of font files. The ones in use are kept as they are asked for.
  if (answer.ok && event.request.destination === "font") event.waitUntil(put(FONTS, event.request, answer.clone()));
  return answer;
}
