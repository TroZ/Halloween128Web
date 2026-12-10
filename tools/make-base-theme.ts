/**
 * Builds the HD version's base theme (themes/base/) from the C128 graphics.
 *
 *   deno task base-theme
 *
 * Every image is drawn by the virtual VIC-II (the same code the Classic and
 * Extended versions use), then scaled up 4x with square pixels. Black becomes
 * transparent. The sounds are made separately by tools/render-sounds.ts.
 */
import { EXTENDED, load, renderFrame, ROOT, type H128 } from "./tests/lib/load.ts";
import { writePng } from "./tests/lib/png.ts";

export const SCALE = 4;
const OUT = new URL("themes/base/", ROOT);

interface Img { w: number; h: number; data: Uint8ClampedArray }

const H: H128 = load(EXTENDED);
H.initScreen();
const { vic, spr } = H;

/** The display window (320x200) of the current machine state, black made transparent. */
function displayWindow(): Img {
  const frame = renderFrame(H);
  const w = vic.DISP_W, h = vic.DISP_H;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = ((y + vic.DISP_Y) * vic.FRAME_W + x + vic.DISP_X) * 4;
      const d = (y * w + x) * 4;
      const black = frame[s] === 0 && frame[s + 1] === 0 && frame[s + 2] === 0;
      data.set([frame[s], frame[s + 1], frame[s + 2], black ? 0 : 255], d);
    }
  }
  return { w, h, data };
}

function crop(img: Img, x0: number, y0: number, w: number, h: number): Img {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = x + x0, sy = y + y0;
      if (sx < 0 || sy < 0 || sx >= img.w || sy >= img.h) continue;
      data.set(img.data.subarray((sy * img.w + sx) * 4, (sy * img.w + sx) * 4 + 4), (y * w + x) * 4);
    }
  }
  return { w, h, data };
}

/** Frames side by side (a sprite sheet). */
function sheet(frames: Img[]): Img {
  const w = frames[0].w, h = frames[0].h;
  const data = new Uint8ClampedArray(w * frames.length * h * 4);
  frames.forEach((f, i) => {
    for (let y = 0; y < h; y++) data.set(f.data.subarray(y * w * 4, (y + 1) * w * 4), (y * w * frames.length + i * w) * 4);
  });
  return { w: w * frames.length, h, data };
}

function save(name: string, img: Img) {
  writePng(new URL(name, OUT), img.data, img.w, img.h, SCALE);
  files.push(name);
}

/** Blank screen with only the given sprites switched on. */
function clearScreen() {
  vic.graphicMode = 0;
  vic.background = 0;
  vic.border = 0;
  for (let n = 1; n <= 8; n++) { vic.sprites[n].on = false; vic.sprites[n].speed = 0; }
}

const AT_X = 24 + 100, AT_Y = 50 + 50;   // where sprites are drawn for capture (display 100,50)

/**
 * Draw sprites and capture a w x h box at the capture point.
 * parts: [sprite number, data, colour code, multicolour, dx, dy]
 */
function capture(w: number, h: number, parts: Array<[number, Uint8Array, number, boolean, number, number]>): Img {
  clearScreen();
  for (const [n, data, color, mc, dx, dy] of parts) {
    spr.setData(n, data);
    spr.sprite(n, 1, color, 0, 0, 0, mc ? 1 : 0);
    spr.movspr(n, AT_X + dx, AT_Y + dy);
  }
  return crop(displayWindow(), AT_X - 24, AT_Y - 50, w, h);
}

const files: string[] = [];
Deno.mkdirSync(OUT, { recursive: true });

// ---- pumpkin: the bitmap alone, cropped to its bounding box ----
clearScreen();
vic.graphicMode = 3;
const screen = displayWindow();
let x0 = screen.w, y0 = screen.h, x1 = -1, y1 = -1;
for (let y = 0; y < screen.h; y++) {
  for (let x = 0; x < screen.w; x++) {
    if (screen.data[(y * screen.w + x) * 4 + 3]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
}
const pumpkin = crop(screen, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
save("pumpkin.png", pumpkin);
save("pumpkin-back.png", insideOf(pumpkin));

/**
 * Black wherever the pumpkin is, holes (eyes, nose, mouth) included; clear
 * outside it. Outside = transparent pixels reachable from the picture's edge.
 */
function insideOf(img: Img): Img {
  const { w, h } = img;
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (outside[i] || img.data[i * 4 + 3]) return;
    outside[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w, y = (i / w) | 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data[i * 4 + 3] = outside[i] ? 0 : 255;
  return { w, h, data };
}

const black = (w: number, h: number): Img => ({ w, h, data: new Uint8ClampedArray(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : 0)) });
save("background.png", black(vic.DISP_W, vic.DISP_H));

// ---- eyes: ring (sprite 1) with the pupil (sprite 3) on top ----
const RING = spr.slot(1), PUPIL = spr.slot(3);
const YELLOW = 8, RED = 3, LIGHT_RED = 11;
save("eye4.png", sheet([
  capture(24, 21, [[1, RING, YELLOW, false, 0, 0]]),                                   // normal
  capture(24, 21, [[1, RING, YELLOW, false, 0, 0], [3, PUPIL, LIGHT_RED, true, 0, 0]]), // flashing pupil (FLASH EYES)
  capture(24, 21, [[1, RING, RED, false, 0, 0]]),                                      // red (RED BLINK)
  capture(24, 21, [[1, RING, RED, false, 0, 0], [3, PUPIL, RED, true, 0, 0]]),           // red with red pupil (CROSS-EYED)
]));

// ---- sprites ----
const ART = H.SPRITE_ART;
save("witch1.png", capture(24, 21, [[5, spr.slot(5), 5, false, 0, 0]]));
save("spider2.png", sheet([6, 7].map((n) => capture(24, 21, [[6, spr.slot(n), 13, false, 0, 0]]))));
save("ghost1.png", capture(24, 21, [[8, spr.slot(8), 2, false, 0, 0]]));     // white: tinted when drawn
save("cat4.png", sheet(ART.catWalk.map((f: string[]) =>
  capture(48, 21, [[6, spr.fromArt(f, 0), 12, false, 0, 0], [7, spr.fromArt(f, 24), 12, false, 24, 0]]))));
// Two of each leg frame: at 30 frames a second "on fours" that keeps Extended's 270 ms leg frames.
const walker = (top: string[], legs: string[][], topColor: number, legColor: number) =>
  sheet(legs.flatMap((l) => {
    const f = capture(24, 42, [[6, spr.fromArt(top), topColor, false, 0, 0], [7, spr.fromArt(l), legColor, false, 0, 21]]);
    return [f, f];
  }));
save("mummy8.png", walker(ART.mummyTop, ART.mummyLegs, 8, 8));
save("monster8.png", walker(ART.monsterTop, ART.monsterLegs, 6, 10));
for (const [letter, art] of [["a", ART.lollipop], ["b", ART.roundCandy], ["c", ART.stickCandy]]) {
  save(`candy ${letter}.png`, capture(24, 21, [[3, spr.fromArt(art), 2, false, 0, 0]]));   // white: tinted
}

// ---- settings ----
// Eye areas: the range of the eye's centre (C128 sprite x 115-135, y 135-148; the
// right eye 97 pixels further right), in pumpkin image pixels.
const eyeRect = (dx: number) => ({
  x: (115 + dx - 24 + 12 - x0) * SCALE,
  y: (135 - 50 + 10.5 - y0) * SCALE,
  w: 20 * SCALE,
  h: 13 * SCALE,
});
const settings = {
  name: "Base (C128)",
  pixelated: true,
  frameRate: 30,
  eyes: { left: eyeRect(0), right: eyeRect(97), home: { x: 0.5, y: 10 / 13 } },
  sprites: {
    witch: { facing: "right", step: 1 },
    ghost: { facing: "left", step: 1, tint: true },
    cat: { facing: "left", step: 4 },
    mummy: { facing: "left", step: 4 },
    monster: { facing: "left", step: 4 },
    candy: { step: 1, tint: true },
  },
};
for (const f of ["spider-move.wav", "ghost.wav", "thunder.wav"]) {
  try { if (Deno.statSync(new URL(f, OUT)).isFile) files.push(f); } catch { /* not rendered yet */ }
}
files.push("theme.js", "theme.json");
files.sort();
const json = JSON.stringify(settings, null, 2);
Deno.writeTextFileSync(new URL("theme.json", OUT), json + "\n");
Deno.writeTextFileSync(new URL("theme.js", OUT),
  "// The base theme's settings (the same as theme.json) and its files, for pages opened from disk.\n" +
  "// Generated by tools/make-base-theme.ts.\n" +
  `HALLOWEEN_THEME(${JSON.stringify({ ...settings, files }, null, 2)});\n`);
console.log(`Wrote ${files.length} files to themes/base/ (pumpkin ${pumpkin.w}x${pumpkin.h} at ${x0},${y0}, x${SCALE}).`);
