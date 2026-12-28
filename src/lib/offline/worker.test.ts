import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BUILD_HEADER, SCREENS } from "./screens";

const SITE = "https://plan.example";
type Handler = (event: object) => void;

let handlers: Record<string, Handler>;
let stores: Map<string, Map<string, Response>>;
let picked: string | undefined;
/** The build that the server has. */
let published: string;
let server: (path: string, init?: RequestInit) => Promise<Response>;

const page = (language: string, path: string) =>
  new Response(`${language} ${path} <script src="/_next/static/chunks/app.js"></script>`, {
    headers: { "Content-Language": language, [BUILD_HEADER]: published },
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
      return { put: async (key: string | Request, answer: Response) => void store.set(urlOf(key), answer) };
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
  published = build;
  await install(build);
}

async function install(build: string) {
  vi.stubEnv("BUILT_AT", build);
  vi.resetModules();
  await import("./worker");
  for (const type of ["install", "activate"]) {
    let work: Promise<unknown> | undefined;
    handlers[type]({ waitUntil: (promise: Promise<unknown>) => (work = promise) });
    await work;
  }
}

type Asked = { part?: string; mode?: string; method?: string; destination?: string; cache?: string };

/** What the worker answers, or undefined if it leaves the request to the browser. */
function ask(path: string, { part, ...more }: Asked = {}) {
  let answer: Promise<Response> | undefined;
  const headers = new Headers(part ? { "Next-Router-Segment-Prefetch": part } : {});
  const mode = part ? "cors" : "navigate";
  const request = { url: SITE + path, method: "GET", mode, destination: "", cache: "default", headers, ...more };
  handlers.fetch({ request, waitUntil: () => {}, respondWith: (promise: Promise<Response>) => (answer = promise) });
  return answer;
}
const reload = (path: string) => ask(path, { cache: "no-cache" });
const textOf = async (answer?: Promise<Response>) => (await (await answer)?.text())?.split(" <")[0];

it("keeps every screen in both languages, with the files they name", async () => {
  await start("1");
  expect([...stores.keys()]).toEqual(["screens-1"]);
  expect(stores.get("screens-1")!.size).toBe(SCREENS.length * 2 + 1);
  server = offline;
  expect(await textOf(ask("/_next/static/chunks/app.js", { mode: "no-cors" }))).toBe("/_next/static/chunks/app.js");
});

it("asks without cookies, so that the picked language and a connection that is stuck don't matter", async () => {
  await start("1");
  const asked = vi.mocked(fetch).mock.calls;
  expect(asked.length).toBe(SCREENS.length * 2 + 1);
  expect(asked.every(([, init]) => init?.credentials === "omit")).toBe(true);
});

it("opens with the kept screen without asking the server, in the language of the device or the picked one", async () => {
  await start("1");
  vi.mocked(fetch).mockClear();
  expect(await textOf(ask("/plans/goal?id=7"))).toBe("ko /plans/goal");
  picked = "en";
  expect(await textOf(ask("/"))).toBe("en /");
  // Going back, or opening a tab again that the browser had put away.
  expect(await textOf(ask("/plans", { cache: "force-cache" }))).toBe("en /plans");
  expect(fetch).not.toHaveBeenCalled();
});

it("opens also when the picked language can't be looked up", async () => {
  await start("1");
  self.cookieStore.get = () => Promise.reject(new Error("no access"));
  expect(await textOf(ask("/plans"))).toBe("ko /plans");
});

it("asks the server on a reload, and shows the kept screen when that fails", async () => {
  await start("1");
  expect(await textOf(reload("/plans"))).toBe("server /plans");
  server = async () => new Response("down", { status: 503 });
  expect(await textOf(reload("/plans"))).toBe("ko /plans");
  server = offline;
  expect(await textOf(reload("/plans"))).toBe("ko /plans");
});

it("leaves the language to the server in browsers that don't tell which one was picked", async () => {
  vi.stubGlobal("self", { ...self, cookieStore: undefined });
  await start("1");
  expect(await textOf(ask("/plans"))).toBe("server /plans");
  server = offline;
  expect(await textOf(ask("/plans"))).toBe("ko /plans");
});

it("waits two seconds for a server that doesn't answer, and then no more until it does", async () => {
  await start("1");
  vi.useFakeTimers();
  server = hanging;
  const seen: (string | undefined)[] = [];
  const open = (path: string) => void textOf(reload(path)).then((text) => seen.push(text));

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

it("doesn't take the screens of another build for its own", async () => {
  await start("1");
  // The new worker is out already, but some servers still have the build before it.
  await expect(install("2")).rejects.toThrow("this build");
  expect(stores.get("screens-1")!.size).toBe(SCREENS.length * 2 + 1);
});
