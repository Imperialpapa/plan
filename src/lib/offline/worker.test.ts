import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SCREENS } from "./screens";

const SITE = "https://plan.example";
type Handler = (event: object) => void;

let handlers: Record<string, Handler>;
let stores: Map<string, Map<string, Response>>;
let picked: string | undefined;
let server: (path: string, init?: RequestInit) => Promise<Response>;

const page = (language: string, path: string) =>
  new Response(`${language} ${path} <script src="/_next/static/chunks/app.js"></script>`, {
    headers: { "Content-Language": language },
  });
const online = async (path: string, init?: RequestInit) => {
  if (path.startsWith("/_next/")) return new Response(path);
  return page(new Headers(init?.headers).get("Accept-Language") ?? "server", path);
};
const offline = () => Promise.reject(new TypeError("Failed to fetch"));
const hanging = () => new Promise<Response>(() => {});

/** As much of a browser as the worker needs. */
beforeEach(() => {
  handlers = {};
  stores = new Map();
  picked = undefined;
  server = online;
  const urlOf = (key: string | Request) => new URL(typeof key === "string" ? key : key.url, SITE).href;
  const pathOf = (key: string | Request) => urlOf(key).slice(SITE.length);
  const load = vi.fn((key: string | Request, init?: RequestInit) => server(pathOf(key), init));
  vi.stubGlobal("fetch", load);
  vi.stubGlobal("navigator", { languages: ["ko-KR", "en"] });
  vi.stubGlobal("caches", {
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (key: string | Request, { cacheName }: { cacheName?: string } = {}) =>
      [...stores].flatMap(([name, store]) => (!cacheName || name === cacheName) && store.get(urlOf(key)) || [])[0]?.clone(),
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      const put = async (key: string | Request, answer: Response) => void store.set(urlOf(key), answer);
      return { put, addAll: (keys: string[]) => Promise.all(keys.map(async (key) => put(key, await load(key)))) };
    },
  });
  vi.stubGlobal("self", {
    location: { origin: SITE },
    cookieStore: { get: async () => picked && { value: picked } },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    addEventListener: (type: string, handler: Handler) => (handlers[type] = handler),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function start(build: string) {
  vi.stubEnv("BUILT_AT", build);
  vi.resetModules();
  await import("./worker");
  for (const type of ["install", "activate"]) {
    let work: Promise<unknown> | undefined;
    handlers[type]({ waitUntil: (promise: Promise<unknown>) => (work = promise) });
    await work;
  }
}

/** What the worker answers, or undefined if it leaves the request to the browser. */
function ask(path: string, { part, ...more }: { part?: string; mode?: string; method?: string; destination?: string } = {}) {
  let answer: Promise<Response> | undefined;
  const headers = new Headers(part ? { "Next-Router-Segment-Prefetch": part } : {});
  const request = { url: SITE + path, method: "GET", mode: part ? "cors" : "navigate", destination: "", headers, ...more };
  handlers.fetch({ request, waitUntil: () => {}, respondWith: (promise: Promise<Response>) => (answer = promise) });
  return answer;
}
const textOf = async (answer?: Promise<Response>) => (await (await answer)?.text())?.split(" <")[0];

it("keeps every screen in both languages, with the files they name", async () => {
  await start("1");
  expect([...stores.keys()]).toEqual(["screens-1"]);
  expect(stores.get("screens-1")!.size).toBe(SCREENS.length * 2 + 1);
  server = offline;
  expect(await textOf(ask("/_next/static/chunks/app.js", { mode: "no-cors" }))).toBe("/_next/static/chunks/app.js");
});

it("shows what the server sends when it answers", async () => {
  await start("1");
  expect(await textOf(ask("/plans"))).toBe("server /plans");
});

it("shows the kept screen without a connection, in the language of the device or the picked one", async () => {
  await start("1");
  server = offline;
  expect(await textOf(ask("/plans/goal?id=7"))).toBe("ko /plans/goal");
  picked = "en";
  expect(await textOf(ask("/"))).toBe("en /");
});

it("shows the kept screen when the server fails", async () => {
  await start("1");
  server = async () => new Response("down", { status: 503 });
  expect(await textOf(ask("/"))).toBe("ko /");
});

it("waits two seconds for a server that doesn't answer, and then no more until it does", async () => {
  await start("1");
  vi.useFakeTimers();
  server = hanging;
  const seen: (string | undefined)[] = [];
  const open = (path: string) => void textOf(ask(path)).then((text) => seen.push(text));

  open("/");
  await vi.advanceTimersByTimeAsync(1900);
  expect(seen).toEqual([]);
  await vi.advanceTimersByTimeAsync(200);
  expect(seen).toEqual(["ko /"]);
  open("/review");
  await vi.advanceTimersByTimeAsync(1);
  expect(seen).toEqual(["ko /", "ko /review"]);

  server = async (path) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return online(path);
  };
  open("/plans");
  await vi.advanceTimersByTimeAsync(1);
  expect(seen.at(-1)).toBe("ko /plans");
  await vi.advanceTimersByTimeAsync(300);
  open("/plans");
  await vi.advanceTimersByTimeAsync(300);
  expect(seen.at(-1)).toBe("server /plans");
});

it("gives the router the parts it got before, and otherwise an error that makes it open the whole screen", async () => {
  await start("1");
  server = async () => page("ko", "part");
  await ask("/plans?_rsc=1", { part: "/_tree" });
  server = offline;
  expect(await textOf(ask("/plans?_rsc=2", { part: "/_tree" }))).toBe("ko part");
  expect((await ask("/review?_rsc=2", { part: "/_tree" }))?.status).toBe(503);
  expect((await ask("/plans", { method: "HEAD", mode: "cors" }))?.status).toBe(503);
  // A part in one language is not for a screen in the other.
  picked = "en";
  expect((await ask("/plans?_rsc=3", { part: "/_tree" }))?.status).toBe(503);
});

it("stays out of everything else", async () => {
  await start("1");
  expect(ask("/api/share", { mode: "cors" })).toBeUndefined();
  expect(ask("/", { method: "POST", mode: "cors" })).toBeUndefined();
  expect(ask("/manifest.webmanifest", { mode: "cors" })).toBeUndefined();
});

it("replaces the screens when a new build comes, and leaves the fonts", async () => {
  await start("1");
  await ask("/_next/static/media/a.woff2", { mode: "cors", destination: "font" });
  await start("2");
  expect([...stores.keys()].sort()).toEqual(["fonts", "screens-2"]);
});

it("leaves what is kept alone until the new build is there in full", async () => {
  await start("1");
  server = async (path, init) => (path === "/review" ? new Response("", { status: 500 }) : online(path, init));
  await expect(start("2")).rejects.toThrow("/review");
  expect(stores.get("screens-1")!.size).toBe(SCREENS.length * 2 + 1);
});
