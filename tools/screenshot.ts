/**
 * Screenshot of a page in headless Chrome, for checking the HD version.
 *
 *   deno task screenshot [page] [out.png] [--start] [--wait=ms] [--size=WxH] [--eval=js]
 *
 * page defaults to hd/index.html; --start clicks the start overlay; --eval runs
 * code in the page before the screenshot (after --wait).
 */
import { ROOT } from "./tests/lib/load.ts";
import { openPage } from "./lib/browser.ts";

const flags = Object.fromEntries(Deno.args.filter((a) => a.startsWith("--")).map((a) => {
  const [k, ...v] = a.slice(2).split("=");
  return [k, v.join("=") || true];
}));
const [pagePath = "hd/index.html", out = "tools/tests/output/screenshot.png"] = Deno.args.filter((a) => !a.startsWith("--"));
const [width, height] = String(flags.size || "1280x800").split("x").map(Number);

Deno.mkdirSync(new URL("tools/tests/output/", ROOT), { recursive: true });
const [file, query = ""] = pagePath.split("?");
const page = await openPage(new URL(file, ROOT).href + (query ? "?" + query : ""), { width, height });
try {
  await page.waitFor("document.readyState", (v) => v === "complete");
  await new Promise((r) => setTimeout(r, 500));
  if (flags.start) await page.evaluate("document.getElementById('start').click()");
  await new Promise((r) => setTimeout(r, Number(flags.wait || 1000)));
  if (typeof flags.eval === "string") console.log(await page.evaluate(flags.eval));
  await page.screenshot(new URL(out, ROOT));
  console.log("wrote", out);
} finally {
  await page.close();
}
