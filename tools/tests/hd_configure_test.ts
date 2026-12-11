/**
 * HD Configure Theme dialog: dragging eye boxes, what the pointer is over,
 * the saved files, and settings applied to a running theme.
 */
import { assert, assertEquals } from "jsr:@std/assert@1";
import { load, ROOT, type H128 } from "./lib/load.ts";

const HD = ["hd/js/cutout.js", "hd/js/themes.js", "hd/js/stage.js", "hd/js/configure.js"];
const BASE_JS = Deno.readTextFileSync(new URL("themes/base/theme.js", ROOT));

type Settings = Record<string, unknown>;
function runThemeJs(src: string): Settings {
  let got: Settings = {};
  (globalThis as Record<string, unknown>).HALLOWEEN_THEME = (s: Settings) => { got = s; };
  (0, eval)(src);
  return got;
}

const BOUNDS = { w: 100, h: 50 };
const BOX = { x: 10, y: 10, w: 20, h: 10 };

Deno.test("dragging an eye box moves it, or moves only the edges held, and keeps it inside", () => {
  const H: H128 = load(HD);
  const drag = H.configure.dragRect;
  assertEquals(drag(BOX, "move", 5, -3, BOUNDS), { x: 15, y: 7, w: 20, h: 10 });
  assertEquals(drag(BOX, "move", 500, 500, BOUNDS), { x: 80, y: 40, w: 20, h: 10 }, "stays inside");
  assertEquals(drag(BOX, "move", -500, -500, BOUNDS), { x: 0, y: 0, w: 20, h: 10 });
  assertEquals(drag(BOX, "e", 7, 99, BOUNDS), { x: 10, y: 10, w: 27, h: 10 }, "east edge only");
  assertEquals(drag(BOX, "nw", 4, 2, BOUNDS), { x: 14, y: 12, w: 16, h: 8 }, "corner moves two edges");
  assertEquals(drag(BOX, "se", 500, 500, BOUNDS), { x: 10, y: 10, w: 90, h: 40 }, "clipped to the pumpkin");
  const tiny = drag(BOX, "w", 100, 0, BOUNDS);
  assertEquals(tiny.w, 4, "never smaller than the smallest box");
  assertEquals(tiny.x + tiny.w, 30, "the far edge stays put");
  assertEquals(drag(BOX, "n", 0, 100, BOUNDS).h, 4);
});

Deno.test("the pointer finds resting crosses, corners, edges and insides", () => {
  const H: H128 = load(HD);
  const eyes = { left: BOX, right: { x: 60, y: 10, w: 20, h: 10 }, home: { x: 0.5, y: 0.8 } };
  const hit = (x: number, y: number) => H.configure.hitTest(eyes, x, y, 2);
  assertEquals(hit(20, 18), { home: "left" }, "the cross wins over the box");
  assertEquals(hit(70, 18), { home: "right" });
  assertEquals(hit(10, 10), { side: "left", handle: "nw" });
  assertEquals(hit(81, 21), { side: "right", handle: "se" });
  assertEquals(hit(20, 9), { side: "left", handle: "n" });
  assertEquals(hit(30, 14), { side: "left", handle: "e" });
  assertEquals(hit(15, 14), { side: "left", handle: "move" });
  assertEquals(hit(45, 15), null);
  assertEquals(hit(15, 30), null);
});

Deno.test("saved settings are tidied: rounded, in range, only the known choices", () => {
  const H: H128 = load(HD);
  const s = H.configure.cleanSettings({
    name: "Mine", extra: { kept: true },
    eyes: { left: { x: 1.234, y: 2.25, w: 3.33, h: 4.44 }, right: { x: 5, y: 6, w: 7, h: 8 }, home: { x: 0.123456, y: 0.75 } },
    frameRate: "200", pixelated: 1,
    sprites: {
      witch: { step: 9, facing: "up" }, ghost: { step: 0, tint: 0 }, candy: { step: 2, tint: 1, facing: "right" },
      dragon: { step: 2 },
    },
  });
  assertEquals(s.name, "Mine");
  assertEquals(s.extra, { kept: true }, "settings the dialog doesn't know about are kept");
  assertEquals(s.eyes.left, { x: 1.2, y: 2.3, w: 3.3, h: 4.4 });
  assertEquals(s.eyes.home, { x: 0.1235, y: 0.75 });
  assertEquals(s.frameRate, 60);
  assertEquals(s.pixelated, true);
  assertEquals(s.sprites, {
    witch: { step: 4, facing: "left" },
    ghost: { step: 1, facing: "left", tint: false },
    candy: { step: 2, tint: true },
  });
  assertEquals(H.configure.cleanSettings({ frameRate: "abc" }).frameRate, 30);
});

Deno.test("sprite sizes are saved as whole percentages in range; 100% isn't written", () => {
  const H: H128 = load(HD);
  const s = H.configure.cleanSettings({
    sprites: {
      witch: { step: 2, facing: "right", size: 40.4 }, cat: { size: 100 }, mummy: { size: 99999 }, monster: { size: 1 },
      spider: { size: 250, step: 3, facing: "right" }, ghost: { size: -5 }, candy: { size: "35" },
    },
  });
  assertEquals(s.sprites.witch, { step: 2, facing: "right", size: 40 });
  assertEquals(s.sprites.cat, { step: 1, facing: "left" });
  assertEquals(s.sprites.mummy.size, 1000);
  assertEquals(s.sprites.monster.size, 5);
  assertEquals(s.sprites.spider, { size: 250 }, "the spider has only a size");
  assert(!("size" in s.sprites.ghost));
  assertEquals(s.sprites.candy.size, 35);
  assert(!("spider" in H.configure.cleanSettings({ sprites: { spider: { size: 100 } } }).sprites), "nothing to save");
  const pe = H.configure.cleanSettings({ sprites: { pumpkin: { size: 72.6, step: 2, facing: "right" }, eye: { size: 100 } } }).sprites;
  assertEquals(pe.pumpkin, { size: 73 }, "the pumpkin has only a size");
  assert(!("eye" in pe), "nor the eye at 100%");
});

Deno.test("theme.json and theme.js give the same settings; base's theme.js keeps its files", () => {
  const H: H128 = load(HD);
  const base = runThemeJs(BASE_JS);
  const { files, ...settings } = base;
  const clean = H.configure.cleanSettings(settings);
  assertEquals(JSON.parse(H.configure.themeJson(clean)), clean);
  assertEquals(runThemeJs(H.configure.themeJs(clean)), clean);
  assertEquals(runThemeJs(H.configure.themeJs(clean, files)), { ...clean, files });
  // tidying twice changes nothing
  assertEquals(H.configure.cleanSettings(clean), clean);
});

Deno.test("applying settings changes the running theme at once and keeps its pictures", () => {
  const H: H128 = load(HD);
  const base = runThemeJs(BASE_JS);
  const { files, ...settings } = base;
  const entry = { folder: "base", files: files as string[], settings };
  H.themes.base = entry;
  H.themes.list = [entry];
  const img = (w: number, h: number) => ({ img: { naturalWidth: w, naturalHeight: h }, pixelated: true });
  const pumpkin = img(1208, 716);
  // deno-lint-ignore no-explicit-any
  const loaded: any = { folder: "base", entry, images: { pumpkin }, candyImages: [img(96, 84)], basePumpkin: pumpkin };
  const s = structuredClone(settings) as Settings & { eyes: { left: { x: number } } };
  s.frameRate = 12;
  s.pixelated = false;
  (s.sprites as Record<string, { step: number }>).cat.step = 2;
  s.eyes.left.x = 300;
  H.themes.apply(loaded, s);
  assertEquals(loaded.frameRate, 12);
  assertEquals(loaded.sprites.cat.step, 2);
  assertEquals(loaded.eyes.left.x, 300);
  assert(!loaded.images.pumpkin.pixelated && !loaded.candyImages[0].pixelated, "smooth pictures");
  assertEquals(loaded.images.pumpkin, pumpkin, "the same picture, not reloaded");
  assertEquals(H.themes.base.settings, s, "base's new settings are the fallback for other themes");
  assertEquals(H.themes.list[0].settings, s, "and the theme list remembers them");
});
