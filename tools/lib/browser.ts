/**
 * Headless Chrome (or Edge) driven over the DevTools protocol, for tools that
 * need a real browser: recording the SID sounds and screenshots of the HD page.
 * Set CHROME to the browser's path if it isn't found.
 */
import { decodeBase64 } from "jsr:@std/encoding@1/base64";

const CANDIDATES = [
  Deno.env.get("CHROME"),
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter((p): p is string => !!p);

export function findBrowser(): string {
  const exe = CANDIDATES.find((p) => { try { return Deno.statSync(p).isFile; } catch { return false; } });
  if (!exe) throw new Error("Chrome or Edge not found: set CHROME to its path.");
  return exe;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Page {
  /** Evaluate an expression in the page (awaiting promises); returns its value. */
  evaluate(expression: string): Promise<unknown>;
  /** Evaluate until `done(value)` is true; returns the value. */
  waitFor(expression: string, done: (v: unknown) => boolean, timeoutMs?: number): Promise<unknown>;
  /** Save a PNG screenshot of the page. */
  screenshot(path: string | URL): Promise<void>;
  /** Send a DevTools protocol command (e.g. Input.dispatchMouseEvent); resolves with its reply. */
  // deno-lint-ignore no-explicit-any
  send(method: string, params?: Record<string, unknown>): Promise<any>;
  close(): Promise<void>;
}

/**
 * Open a page. fileAccess (default true) lets pages opened from disk read
 * each other's files; false behaves like a normal browser (pictures can't
 * be read back from canvases).
 */
export async function openPage(url: string, opts: { width?: number; height?: number; fileAccess?: boolean } = {}): Promise<Page> {
  const { width = 1280, height = 800, fileAccess = true } = opts;
  const profile = Deno.makeTempDirSync();
  const proc = new Deno.Command(findBrowser(), {
    args: [
      "--headless=new", "--disable-gpu", "--no-first-run", "--mute-audio", "--hide-scrollbars",
      "--autoplay-policy=no-user-gesture-required",
      ...(fileAccess ? ["--allow-file-access-from-files"] : []), `--user-data-dir=${profile}`,
      `--window-size=${width},${height}`, "--remote-debugging-port=0", url,
    ],
    stdout: "null",
    stderr: "null",
  }).spawn();

  const close = async () => {
    try { proc.kill(); } catch { /* already gone */ }
    await proc.status;
    for (let i = 0; i < 10; i++) {
      try { Deno.removeSync(profile, { recursive: true }); break; } catch { await sleep(200); }
    }
  };

  try {
    // The browser writes its DevTools port to DevToolsActivePort in the profile.
    let port = "";
    for (let i = 0; i < 150 && !port; i++) {
      try { port = Deno.readTextFileSync(`${profile}/DevToolsActivePort`).split(/\r?\n/)[0].trim(); } catch { /* not yet */ }
      if (!port) await sleep(100);
    }
    if (!port) throw new Error("the browser did not start");
    let target: { webSocketDebuggerUrl: string } | undefined;
    for (let i = 0; i < 100 && !target; i++) {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((t: { type: string; url: string }) => t.type === "page" && t.url.startsWith("file:"));
      if (!target) await sleep(100);
    }
    if (!target) throw new Error("the page did not open");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0;
    const pending = new Map<number, (msg: Record<string, unknown>) => void>();
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      const fn = pending.get(msg.id);
      if (fn) { pending.delete(msg.id); fn(msg); }
    };
    // deno-lint-ignore no-explicit-any
    const send = (method: string, params: Record<string, unknown> = {}): Promise<any> => new Promise((resolve) => {
      const my = ++id;
      pending.set(my, resolve);
      ws.send(JSON.stringify({ id: my, method, params }));
    });
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

    const evaluate = async (expression: string) => {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "evaluate failed");
      return r.result?.result?.value;
    };
    return {
      evaluate,
      send,
      async waitFor(expression, done, timeoutMs = 60000) {
        const end = Date.now() + timeoutMs;
        while (Date.now() < end) {
          const v = await evaluate(expression);
          if (done(v)) return v;
          await sleep(100);
        }
        throw new Error(`timed out waiting for ${expression}`);
      },
      async screenshot(path) {
        const r = await send("Page.captureScreenshot", { format: "png" });
        Deno.writeFileSync(path, decodeBase64(r.result.data));
      },
      async close() { ws.close(); await close(); },
    };
  } catch (e) {
    await close();
    throw e;
  }
}
