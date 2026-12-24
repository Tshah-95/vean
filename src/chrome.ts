// A headless Chrome of our own, driven over its debugging port: tabs that open a page, run code in
// it and picture it. The exporter and the capture share it; nothing opens a window.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

/** VEAN_CHROME, or the newest headless Chrome a tool on this machine already downloaded. */
function chromePath() {
  if (process.env.VEAN_CHROME) return process.env.VEAN_CHROME;
  const roots = [
    join(homedir(), "Library/Caches/ms-playwright"),
    join(homedir(), ".cache/ms-playwright"),
    join(homedir(), ".cache/puppeteer"),
  ];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const found = [
      ...new Bun.Glob("**/chrome-headless-shell").scanSync({ cwd: root, onlyFiles: true }),
    ];
    const newest = found.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
    if (newest) return join(root, newest);
  }
  throw new Error(
    "No headless Chrome. Run `bunx playwright install chromium-headless-shell`, or set VEAN_CHROME.",
  );
}

type Answer = {
  result?: { value?: unknown };
  data?: string;
  exceptionDetails?: { text: string; exception?: { description?: string } };
};
export type Tab = {
  open: (url: string) => Promise<void>;
  /** Runs an expression in the page and hands back its value. */
  run: <T>(expression: string) => Promise<T>;
  /** Waits until an expression is true. */
  until: (expression: string, what: string, seconds?: number) => Promise<void>;
  picture: () => Promise<Buffer>;
  /** A real press of the mouse on the first thing a selector finds: its middle, or a point on it. */
  click: (css: string, at?: Spot) => Promise<void>;
  /** Takes the mouse off the page, so nothing on it is drawn as pointed at. */
  away: () => Promise<void>;
};
export type Size = { w: number; h: number };
/** A point on something: pixels from its top left, or a place, where it is a map. */
export type Spot = { x: number; y: number } | { lng: number; lat: number };

/** A MapLibre or Mapbox map, as far as finding a place on it goes. */
type PageMap = {
  project: (place: [number, number]) => { x: number; y: number };
  getContainer: () => HTMLElement;
  isMoving: () => boolean;
};

/** Runs in every page before its own code: keeps any map the page announces with an event. */
function keepMaps() {
  const page = window as unknown as { veanMaps: PageMap[] };
  page.veanMaps = [];
  const send = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function (event) {
    const map = event instanceof CustomEvent ? event.detail : undefined;
    if (typeof map?.project === "function" && typeof map.getContainer === "function")
      page.veanMaps.push(map);
    return send.call(this, event);
  };
}

/** Runs in the page. Self-contained: it is sent there as text. Where to press, or what is wrong. */
function aim(css: string, spot?: Spot): { x: number; y: number } | string {
  const el = document.querySelector(css);
  if (!el) return `Nothing on the page matches ${css}`;
  el.scrollIntoView({ block: "nearest" });
  const box = el.getBoundingClientRect();
  if (!spot) return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const said = JSON.stringify(spot);
  let on = spot as { x: number; y: number };
  if ("lng" in spot) {
    const map = (window as unknown as { veanMaps?: PageMap[] }).veanMaps?.findLast((one) => {
      const holder = one.getContainer();
      return holder.isConnected && (el.contains(holder) || holder.contains(el));
    });
    if (!map)
      return `The page did not say what map is on ${css}, so ${said} cannot be found on it. It says so with an event: dispatchEvent(new CustomEvent("map-ready", { detail: map })). Or give the point in pixels, { "x", "y" }.`;
    const holder = map.getContainer().getBoundingClientRect();
    const found = map.project([spot.lng, spot.lat]);
    on = { x: holder.x - box.x + found.x, y: holder.y - box.y + found.y };
  }
  const at = { x: box.x + on.x, y: box.y + on.y };
  if (on.x < 0 || on.y < 0 || on.x > box.width || on.y > box.height)
    return `${said} is outside ${css}, which is ${Math.round(box.width)} by ${Math.round(box.height)}.`;
  const hit = document.elementFromPoint(at.x, at.y);
  const reached = hit && ("lng" in spot ? hit.matches("canvas") : el.contains(hit));
  if (reached) return at;
  const top = hit?.closest("[aria-label], button, a") ?? hit;
  const name = top?.getAttribute("aria-label") ?? top?.textContent?.trim().slice(0, 40);
  return hit
    ? `At ${said} on ${css} something else is in front: ${top?.tagName.toLowerCase()}${name ? ` "${name}"` : ""}.`
    : `${said} on ${css} is off the page as it stands. Make it wider or higher.`;
}

export async function withChrome<T>(size: Size, work: (tab: () => Promise<Tab>) => Promise<T>) {
  const home = mkdtempSync(join(tmpdir(), "vean-"));
  const chrome = Bun.spawn(
    [
      chromePath(),
      "--remote-debugging-port=0",
      `--user-data-dir=${home}`,
      `--window-size=${size.w},${size.h}`,
      "--hide-scrollbars",
      // Maps and shaders draw with WebGL, on the machine's own graphics.
      ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      "about:blank",
    ],
    { stderr: "pipe", stdout: "ignore" },
  );
  try {
    let heard = "";
    const reader = chrome.stderr.getReader();
    while (!/ws:\/\/\S+/.test(heard)) {
      const { value, done } = await reader.read();
      if (done) throw new Error(`Chrome did not start: ${heard}`);
      heard += new TextDecoder().decode(value);
    }
    const port = /ws:\/\/[^:]+:(\d+)/.exec(heard)?.[1];
    return await work(async () => {
      const made = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
      const socket = new WebSocket((await made.json()).webSocketDebuggerUrl);
      await new Promise((done) => {
        socket.onopen = done;
      });
      const waiting = new Map<number, (answer: Answer) => void>();
      let count = 0;
      socket.onmessage = (message) => {
        const answer = JSON.parse(String(message.data));
        waiting.get(answer.id)?.(answer.result ?? {});
        waiting.delete(answer.id);
      };
      const ask = (method: string, params = {}) =>
        new Promise<Answer>((done) => {
          waiting.set(++count, done);
          socket.send(JSON.stringify({ id: count, method, params }));
        });
      const run = async <V>(expression: string) => {
        const answer = await ask("Runtime.evaluate", {
          expression,
          awaitPromise: true,
          returnByValue: true,
        });
        const wrong = answer.exceptionDetails;
        if (wrong) throw new Error(wrong.exception?.description ?? wrong.text);
        return answer.result?.value as V;
      };
      await ask("Emulation.setDeviceMetricsOverride", {
        width: size.w,
        height: size.h,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await ask("Page.enable");
      await ask("Page.addScriptToEvaluateOnNewDocument", { source: `(${keepMaps.toString()})()` });
      const until: Tab["until"] = async (expression, what, seconds = 10) => {
        for (let i = 0; i < seconds * 10; i++) {
          // A page still navigating throws; it is asked again.
          if (await run<boolean>(expression).catch(() => false)) return;
          await Bun.sleep(100);
        }
        throw new Error(`Waited ${seconds}s for ${what}.`);
      };
      return {
        run,
        until,
        open: async (url) => {
          await ask("Page.navigate", { url });
        },
        away: async () => {
          await ask("Input.dispatchMouseEvent", { type: "mouseMoved", x: -10, y: -10 });
        },
        click: async (css, spot) => {
          // A place is only somewhere once the map is up and has stopped.
          if (spot && "lng" in spot)
            await until("veanMaps.length > 0 && veanMaps.every((m) => !m.isMoving())", "").catch(
              () => undefined,
            );
          const at = await run<{ x: number; y: number } | string>(
            `(${aim.toString()})(${JSON.stringify(css)}, ${JSON.stringify(spot)})`,
          );
          if (typeof at === "string") throw new Error(at);
          for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
            await ask("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
        },
        picture: async () => {
          const { data } = await ask("Page.captureScreenshot", {
            format: "png",
            optimizeForSpeed: true,
          });
          return Buffer.from(data ?? "", "base64");
        },
      };
    });
  } finally {
    chrome.kill();
    await chrome.exited;
    rmSync(home, { recursive: true, force: true });
  }
}
