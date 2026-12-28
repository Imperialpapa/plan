/**
 * Looks after the opening of a page. It arrives with grey blocks, and the app's
 * scripts put the plans in their place. When the connection fails in between,
 * browsers don't ask for a script again, and the blocks would stay for good.
 *
 * This function is written into every page (app/[lang]/layout.tsx), ahead of
 * all else, so that it runs even when nothing else arrives. That is why
 * everything it needs has to be inside it.
 */
export function watchOpening() {
  type File = HTMLScriptElement | HTMLLinkElement;

  const opening = new AbortController();
  const arrived = new Set<string>();
  /** What is being fetched again, each with a way to stop it. */
  const wanted = new Map<string, AbortController>();
  /** How long nothing may come before another connection is tried: this one may be dead without the browser noticing. */
  let patience = 3000;
  /** When a file last came by itself, and when those that are fetched again last got further. */
  let news = performance.now();
  let sign = news;
  let isTrying = false;
  let isStartingOver = false;
  /** Shows components/late-notice.tsx. It isn't among the app's styles, because those may be missing too. */
  const notice = document.createElement("style");
  notice.textContent = ".bones{display:none}.late{display:block}";

  const has = (what: string) => document.querySelector(what) !== null;
  /** The app has yet to draw. The notice comes and goes with the grey blocks. */
  const isGrey = () => has(".late");
  /** The page itself broke off in its main part or before. */
  const isCutOff = () => !has("main ~ *");

  /** The address of one of the app's scripts or styles, as it is written in the page. */
  function addressOf(file: unknown): string | null {
    let address: string | null = null;
    if (file instanceof HTMLScriptElement && !file.noModule) address = file.getAttribute("src");
    else if (file instanceof HTMLLinkElement && file.rel === "stylesheet") address = file.getAttribute("href");
    return address?.startsWith("/_next/") ? address : null;
  }

  /**
   * Fetches what is missing over another connection. Whether the one before is dead
   * or the line just slow shows on the way: it starts with one file, goes on with
   * more and more, and stops as soon as something comes by itself after all,
   * because a slow line has nothing to spare.
   */
  async function tryAnother(missing: File[]) {
    const before = news;
    isTrying = true;
    for (let count = 1; missing.length && news === before; count *= 2) {
      await Promise.all(missing.splice(0, count).map(bring));
    }
    if (news !== before) patience *= 2;
    isTrying = false;
  }

  /** Asks for a file until it comes. Gives up after some minutes, when only the person can tell whether to go on. */
  async function bring(file: File) {
    const address = addressOf(file)!;
    if (wanted.has(address)) return;
    let most = 0;
    for (let attempt = 1; attempt <= 20 && !arrived.has(address); attempt++) {
      const stop = new AbortController();
      wanted.set(address, stop);
      // As long as something comes it goes on, however slow the line is.
      const limit = Math.min(4000 * attempt, 20000);
      let timer = setTimeout(() => stop.abort(), limit);
      try {
        const answer = await fetch(address, {
          // Without cookies a request gets another connection than the ones before, which may be dead.
          credentials: attempt % 2 ? "omit" : "same-origin",
          cache: "no-store",
          signal: stop.signal,
        });
        if (answer.status === 404) return startOver();
        if (answer.ok) {
          const reader = answer.body!.getReader();
          const decoder = new TextDecoder();
          let text = "";
          for (let part = await reader.read(); !part.done; part = await reader.read()) {
            text += decoder.decode(part.value, { stream: true });
            // A connection that breaks off at the same place again and again gets nowhere.
            if (text.length > most) {
              most = text.length;
              sign = performance.now();
            }
            clearTimeout(timer);
            timer = setTimeout(() => stop.abort(), limit);
          }
          return put(file, address, text);
        }
      } catch {
        // The next attempt may work.
      } finally {
        clearTimeout(timer);
      }
      if (arrived.has(address)) return;
      await new Promise((resolve) => {
        setTimeout(resolve, Math.min(500 * 2 ** attempt, 4000));
        addEventListener("online", resolve, { once: true });
      });
    }
  }

  /** Does what the file would have done, had it come by itself. */
  function put(file: File, address: string, text: string) {
    arrived.add(address);
    if (file instanceof HTMLScriptElement) {
      const script = document.createElement("script");
      // The app tells its scripts apart by their address, which it reads while they run.
      script.text = `document.currentScript.setAttribute("src",${JSON.stringify(address)});${text}`;
      document.head.append(script);
    } else {
      const style = document.createElement("style");
      // The addresses in it start from where it lies.
      style.textContent = text.replaceAll("url(../", `url(${new URL("..", file.href).pathname}`);
      file.after(style);
      // Nothing is drawn as long as the page waits for this one.
      file.disabled = true;
    }
  }

  function reload() {
    // When the page itself is stuck, the browser would answer from what it has of it, and be stuck again.
    if (document.readyState === "loading") window.stop();
    location.reload();
  }

  /**
   * For when this page can't be completed: it broke off too early, or the server
   * has a newer version, as the browser may have kept this one from an earlier visit.
   */
  function startOver() {
    const [opened] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    // Once is enough. If that doesn't help, the person decides.
    if (isStartingOver || !(isGrey() || isCutOff()) || opened?.type === "reload") return;
    isStartingOver = true;
    reload();
  }

  function onSettled(event: Event) {
    const address = addressOf(event.target);
    if (address === null) return;
    if (event.type === "load") {
      arrived.add(address);
      wanted.get(address)?.abort();
      news = performance.now();
    } else {
      // The app would give up on the file, and not notice when it comes after all.
      event.stopImmediatePropagation();
      void bring(event.target as File);
    }
  }

  const { signal } = opening;
  document.addEventListener("load", onSettled, { capture: true, signal });
  document.addEventListener("error", onSettled, { capture: true, signal });
  // The button in components/late-notice.tsx has to work without the app, and also when the app is running already
  // and lacks one file. Then React keeps the click to itself, unless it is caught before.
  document.addEventListener(
    "click",
    (event) => {
      if ((event.target as Element).closest(".late button")) reload();
    },
    { capture: true, signal },
  );

  const timer = setInterval(() => {
    // Files that failed are on this list too. They have no size, unless they broke off halfway.
    const received = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(
      ({ name, decodedBodySize }) => decodedBodySize && ![...wanted.keys()].some((address) => name.endsWith(address)),
    );
    news = Math.max(news, ...received.map(({ responseEnd }) => responseEnd));
    const missing = [...document.querySelectorAll<File>("script, link")].filter((file) => {
      const address = addressOf(file);
      // A slow phone may have received a script and not have come to run it.
      return address !== null && !arrived.has(address) && !received.some(({ name }) => name.endsWith(address));
    });
    if (document.readyState !== "loading" && !missing.length && !isGrey() && !isCutOff()) {
      clearInterval(timer);
      opening.abort();
      notice.remove();
      return;
    }
    const now = performance.now();
    const left = missing.filter((file) => !wanted.has(addressOf(file)!));
    if (left.length && !isTrying && now - news > patience) void tryAnother(left);
    // If no file is missing it takes longer, as the app may be about to draw.
    const limit = patience + (missing.length ? 3000 : 7000);
    if (now - Math.max(news, sign) <= limit) return;
    if (isCutOff()) startOver();
    if (isGrey() && !notice.isConnected) document.head.append(notice);
  }, 500);
}
