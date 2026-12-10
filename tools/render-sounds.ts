/**
 * Records the C128 sounds for the HD base theme (spider-move, ghost and
 * thunder .wav in themes/base/) by running tools/sounds/render-sounds.html in
 * headless Chrome (or Edge), which plays them on the virtual SID into an
 * OfflineAudioContext.
 *
 *   deno task base-sounds            (set CHROME=path\to\chrome.exe if it isn't found)
 */
import { ROOT } from "./tests/lib/load.ts";
import { openPage } from "./lib/browser.ts";
import { fromFileUrl } from "jsr:@std/path@1";
import { decodeBase64 } from "jsr:@std/encoding@1/base64";

const page = await openPage(new URL("tools/sounds/render-sounds.html", ROOT).href);
let result: string;
try {
  result = String(await page.waitFor("document.getElementById('out').textContent", (t) => t !== "rendering"));
} finally {
  await page.close();
}
const m = result.match(/^(SOUNDS|ERROR):([\s\S]*):END$/);
if (!m || m[1] === "ERROR") {
  console.error("Rendering failed:", m ? m[2] : result.slice(0, 500));
  Deno.exit(1);
}
const sounds: Record<string, string> = JSON.parse(m[2]);
for (const [name, b64] of Object.entries(sounds)) {
  const bytes = decodeBase64(b64);
  Deno.writeFileSync(fromFileUrl(new URL(`themes/base/${name}.wav`, ROOT)), bytes);
  console.log(`${name}.wav  ${((bytes.length - 44) / 2 / 44100).toFixed(2)} s`);
}
