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
  /** A real press of the mouse in the middle of the first thing a selector finds. */
  click: (css: string) => Promise<void>;
  /** Takes the mouse off the page, so nothing on it is drawn as pointed at. */
  away: () => Promise<void>;
};
export type Size = { w: number; h: number };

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
      return {
        run,
        open: async (url) => {
          await ask("Page.navigate", { url });
        },
        until: async (expression, what, seconds = 10) => {
          for (let i = 0; i < seconds * 10; i++) {
            // A page still navigating throws; it is asked again.
            if (await run<boolean>(expression).catch(() => false)) return;
            await Bun.sleep(100);
          }
          throw new Error(`Waited ${seconds}s for ${what}.`);
        },
        away: async () => {
          await ask("Input.dispatchMouseEvent", { type: "mouseMoved", x: -10, y: -10 });
        },
        click: async (css) => {
          const at = await run<{ x: number; y: number } | null>(
            `(() => { const el = document.querySelector(${JSON.stringify(css)}); if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
          );
          if (!at) throw new Error(`Nothing on the page matches ${css}`);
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
