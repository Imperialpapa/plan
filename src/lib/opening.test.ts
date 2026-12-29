import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchOpening } from "./opening";

/** As much of a page as the function needs. */
class Script {
  noModule = false;
  text = "";
  constructor(private readonly address = "") {}
  getAttribute = () => this.address;
}
class Style {
  rel = "stylesheet";
  disabled = false;
  textContent = "";
  isConnected = false;
  next?: Style;
  constructor(private readonly address = "") {}
  getAttribute = () => this.address;
  get href() {
    return `https://plan.example${this.address}`;
  }
  after(next: Style) {
    this.next = next;
  }
  remove() {
    this.isConnected = false;
  }
}

const APP = "/_next/static/chunks/app.js";
const LOOKS = "/_next/static/chunks/looks.css";
let files: (Script | Style)[];
let readyState: DocumentReadyState;
let isGrey: boolean;
let isCutOff: boolean;
/** What was put into the page: scripts, and the style that shows the notice. */
let ran: string[];
let notice: Style | undefined;
let received: { name: string; decodedBodySize: number; responseEnd: number }[];
let opened: "navigate" | "reload";
let handlers: Record<string, (event: object) => void>;
let server: (address: string, init: RequestInit) => Promise<Response>;
const stop = vi.fn();
const reload = vi.fn();

const isTold = () => notice?.isConnected ?? false;
const after = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const arrive = (file: Script | Style) => handlers.load({ type: "load", target: file });
const fail = (file: Script | Style) => {
  const stopImmediatePropagation = vi.fn();
  handlers.error({ type: "error", target: file, stopImmediatePropagation });
  return stopImmediatePropagation;
};
const offline = () => Promise.reject(new TypeError("Failed to fetch"));

/** A server that answers bit by bit, as the test says. */
function slowServer() {
  const signals: AbortSignal[] = [];
  const answers: ReadableStreamDefaultController<Uint8Array>[] = [];
  server = async (address, { signal }) => {
    signals.push(signal!);
    const body = new ReadableStream<Uint8Array>({
      start(answer) {
        answers.push(answer);
        signal!.addEventListener("abort", () => answer.error(signal!.reason));
      },
    });
    return new Response(body);
  };
  return { signals, answers };
}

beforeEach(() => {
  vi.useFakeTimers();
  files = [new Script(APP), new Style(LOOKS)];
  readyState = "complete";
  isGrey = true;
  isCutOff = false;
  ran = [];
  received = [];
  opened = "navigate";
  handlers = {};
  notice = undefined;
  stop.mockClear();
  reload.mockClear();
  server = async (address) => new Response(`text of ${address}`);
  vi.stubGlobal("HTMLScriptElement", Script);
  vi.stubGlobal("HTMLLinkElement", Style);
  vi.stubGlobal("window", { stop });
  vi.stubGlobal("location", { reload });
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("fetch", vi.fn((address: string, init: RequestInit) => server(address, init)));
  vi.stubGlobal("performance", {
    now: () => Date.now(),
    getEntriesByType: (type: string) => (type === "navigation" ? [{ type: opened }] : received),
  });
  vi.stubGlobal("document", {
    get readyState() {
      return readyState;
    },
    head: {
      append(file: Script | Style) {
        if (file instanceof Script) ran.push(file.text);
        else Object.assign((notice = file), { isConnected: true });
      },
    },
    createElement: (name: string) => (name === "script" ? new Script() : new Style()),
    querySelector: (what: string) => ((what === ".late" ? isGrey : !isCutOff) ? {} : null),
    querySelectorAll: () => files,
    addEventListener(type: string, handler: (event: object) => void, { capture, signal }: AddEventListenerOptions) {
      // Otherwise the app may keep the event to itself.
      expect(capture).toBe(true);
      handlers[type] = (event) => signal!.aborted || handler(event);
    },
  });
  watchOpening();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("does nothing when all goes well", async () => {
  files.forEach(arrive);
  isGrey = false;
  await after(60_000);
  expect(fetch).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  expect(isTold()).toBe(false);
});

it("fetches a script that failed and runs it under its own address", async () => {
  arrive(files[1]);
  expect(fail(files[0])).toHaveBeenCalled();
  await after(0);
  // Without cookies, for a connection of its own.
  expect(fetch).toHaveBeenCalledExactlyOnceWith(APP, expect.objectContaining({ credentials: "omit", cache: "no-store" }));
  expect(ran).toEqual([`document.currentScript.setAttribute("src","${APP}");text of ${APP}`]);
});

it("puts in the styles, with the addresses in them, when they failed", async () => {
  server = async () => new Response("@font-face{src:url(../media/a.woff2)}");
  fail(files[1]);
  await after(0);
  const { next, disabled } = files[1] as Style;
  expect(next!.textContent).toBe("@font-face{src:url(/_next/static/media/a.woff2)}");
  expect(disabled).toBe(true);
});

it("fetches what is missing when nothing arrives any more", async () => {
  await after(2900);
  expect(fetch).not.toHaveBeenCalled();
  await after(700);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(ran.length).toBe(1);
  // If the first one does come in the end, it isn't fetched again.
  arrive(files[0]);
  await after(20_000);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("takes only one file to find out that the line is slow, not dead", async () => {
  const { signals, answers } = slowServer();
  await after(3600);
  expect(signals.length).toBe(1);
  answers[0].enqueue(new Uint8Array(100));
  // The first request gets there before the second one.
  arrive(files[0]);
  await after(0);
  expect(signals[0].aborted).toBe(true);
  expect(ran).toEqual([]);
  // From now on it waits longer.
  await after(5400);
  expect(signals.length).toBe(1);
  await after(1000);
  expect(signals.length).toBe(2);
});

it("doesn't break off a file that comes slowly, but one that stops coming", async () => {
  const { signals, answers } = slowServer();
  arrive(files[1]);
  fail(files[0]);
  for (let i = 0; i < 20; i++) {
    await after(3000);
    answers[0].enqueue(new TextEncoder().encode("a"));
  }
  expect(signals.map(({ aborted }) => aborted)).toEqual([false]);
  expect(isTold()).toBe(false);
  await after(3900);
  expect(signals[0].aborted).toBe(false);
  await after(700);
  expect(signals[0].aborted).toBe(true);

  answers[1].enqueue(new TextEncoder().encode("done"));
  answers[1].close();
  await after(0);
  expect(ran).toEqual([`document.currentScript.setAttribute("src","${APP}");done`]);
});

it("lets a file wait for its turn as long as another one comes", async () => {
  const { signals, answers } = slowServer();
  files.forEach(fail);
  for (let i = 0; i < 20; i++) {
    await after(3000);
    answers[0].enqueue(new TextEncoder().encode("a"));
  }
  expect(signals.map(({ aborted }) => aborted)).toEqual([false, false]);
});

it("takes a new connection each time one fails", async () => {
  server = offline;
  arrive(files[1]);
  fail(files[0]);
  await after(20_000);
  const { calls } = vi.mocked(fetch).mock;
  expect(calls.length).toBeGreaterThan(5);
  // The page's own one, which has the cookies, may have died unnoticed.
  expect(calls.every(([, init]) => init!.credentials === "omit")).toBe(true);
});

it("asks over both connections after silence, and takes the one that answers", async () => {
  const signals: AbortSignal[] = [];
  server = (address, { credentials, signal }) =>
    new Promise((resolve, reject) => {
      signals.push(signal!);
      signal!.addEventListener("abort", () => reject(signal!.reason));
      if (credentials === "same-origin") resolve(new Response(`text of ${address}`));
    });
  arrive(files[1]);
  fail(files[0]);
  await after(3900);
  expect(signals.length).toBe(1);
  await after(700);
  expect(signals.length).toBe(3);
  expect(ran.length).toBe(1);
  expect(signals.every(({ aborted }) => aborted)).toBe(true);
});

it("doesn't wait for the silent one when the other one fails", async () => {
  let isBack = false;
  server = (address, { credentials, signal }) => {
    // A new connection is met with silence once, and refused from then on until the line is back.
    if (credentials === "omit" && vi.mocked(fetch).mock.calls.length > 1) {
      return isBack ? Promise.resolve(new Response(`text of ${address}`)) : offline();
    }
    return new Promise((_, reject) => signal!.addEventListener("abort", () => reject(signal!.reason)));
  };
  arrive(files[1]);
  fail(files[0]);
  await after(30_000);
  expect(ran.length).toBe(0);
  isBack = true;
  await after(5000);
  expect(ran.length).toBe(1);
});

it("stops the slower one when both answer", async () => {
  const cancelled: string[] = [];
  server = async (address, { credentials, signal }) => {
    // The first request is met with silence.
    if (vi.mocked(fetch).mock.calls.length === 1) {
      return new Promise((_, reject) => signal!.addEventListener("abort", () => reject(signal!.reason)));
    }
    await new Promise((resolve) => setTimeout(resolve, credentials === "omit" ? 100 : 200));
    const body = new ReadableStream<Uint8Array>({
      async pull(answer) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        answer.enqueue(new TextEncoder().encode(credentials));
        answer.close();
      },
      cancel: () => void cancelled.push(credentials!),
    });
    return new Response(body);
  };
  arrive(files[1]);
  fail(files[0]);
  await after(6000);
  expect(cancelled).toEqual(["same-origin"]);
  expect(ran).toEqual([`document.currentScript.setAttribute("src","${APP}");omit`]);
});

it("leaves a slow connection alone as long as something arrives", async () => {
  for (let i = 0; i < 10; i++) {
    received.push({ name: `font-${i}`, decodedBodySize: 8000, responseEnd: Date.now() });
    await after(2000);
  }
  expect(fetch).not.toHaveBeenCalled();
  expect(isTold()).toBe(false);
});

it("doesn't take failures for something that arrives", async () => {
  server = offline;
  fail(files[0]);
  for (let i = 0; i < 4; i++) {
    received.push({ name: `font-${i}`, decodedBodySize: 0, responseEnd: Date.now() });
    // This one broke off halfway.
    received.push({ name: `https://plan.example${APP}`, decodedBodySize: 900, responseEnd: Date.now() });
    await after(2000);
  }
  expect(isTold()).toBe(true);
});

it("tells the person when it doesn't work, and goes on until it does", async () => {
  server = offline;
  files.forEach(fail);
  await after(5000);
  expect(isTold()).toBe(false);
  await after(2000);
  expect(isTold()).toBe(true);

  server = async (address) => new Response(`text of ${address}`);
  await after(4000);
  expect(ran.length).toBe(1);
  isGrey = false;
  await after(500);
  expect(isTold()).toBe(false);
});

it("tells the person when nothing is missing and the blocks are still there", async () => {
  files.forEach(arrive);
  await after(9900);
  expect(isTold()).toBe(false);
  await after(700);
  expect(isTold()).toBe(true);
});

it("tells the person when the connection breaks off after a few characters every time", async () => {
  server = async () => {
    let isBroken = false;
    const body = new ReadableStream<Uint8Array>({
      pull(answer) {
        if (isBroken) answer.error(new TypeError("network error"));
        else answer.enqueue(new Uint8Array(2));
        isBroken = true;
      },
    });
    return new Response(body);
  };
  files.forEach(fail);
  await after(7000);
  expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(4);
  expect(isTold()).toBe(true);
});

it("stops asking after a while", async () => {
  server = offline;
  files.forEach(fail);
  await after(600_000);
  const { calls } = vi.mocked(fetch).mock;
  expect(calls.length).toBe(60);
});

it("reloads a page whose files are gone from the server, but only once", async () => {
  server = async () => new Response("gone", { status: 404 });
  files.forEach(fail);
  await after(0);
  expect(reload).toHaveBeenCalledTimes(1);

  reload.mockClear();
  opened = "reload";
  watchOpening();
  fail(files[0]);
  await after(8000);
  expect(reload).not.toHaveBeenCalled();
  expect(isTold()).toBe(true);
});

it("reloads a page that itself broke off, but only once", async () => {
  files = [];
  readyState = "loading";
  isGrey = false;
  isCutOff = true;
  await after(9900);
  expect(reload).not.toHaveBeenCalled();
  await after(60_000);
  expect(reload).toHaveBeenCalledTimes(1);

  reload.mockClear();
  opened = "reload";
  watchOpening();
  await after(60_000);
  expect(reload).not.toHaveBeenCalled();
});

it("leaves a page alone that never ends but works", async () => {
  files.forEach(arrive);
  readyState = "loading";
  isGrey = false;
  await after(60_000);
  expect(reload).not.toHaveBeenCalled();
  expect(isTold()).toBe(false);
});

it("reloads when the button is pressed", () => {
  const button = { closest: (what: string) => what === ".late button" };
  handlers.click({ target: button });
  expect(reload).toHaveBeenCalledTimes(1);
  expect(stop).not.toHaveBeenCalled();
  handlers.click({ target: { closest: () => null } });
  expect(reload).toHaveBeenCalledTimes(1);

  // Doesn't wait for a page that is stuck.
  readyState = "loading";
  handlers.click({ target: button });
  expect(reload).toHaveBeenCalledTimes(2);
  expect(stop).toHaveBeenCalledTimes(1);
});
