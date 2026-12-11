/**
 * HD themes: file names, filling gaps from base, eye areas, and the stage's
 * layout and animation clock.
 */
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@1";
import { load, ROOT, type H128 } from "./lib/load.ts";
import { readPng } from "./lib/png.ts";

const HD = ["hd/js/themes.js", "hd/js/stage.js"];
const BASE_JS = Deno.readTextFileSync(new URL("themes/base/theme.js", ROOT));

/** The base theme's settings and files, as its theme.js gives them. */
function baseTheme() {
  let got: Record<string, unknown> = {};
  (globalThis as Record<string, unknown>).HALLOWEEN_THEME = (s: Record<string, unknown>) => { got = s; };
  (0, eval)(BASE_JS);
  const { files, ...settings } = got;
  return { folder: "base", files: files as string[], settings };
}

Deno.test("file names: pictures, sprite sheets with frame counts, candy letters, numbered sounds", () => {
  const H: H128 = load(HD);
  const p = H.themes.parseFiles([
    "background.jpg", "Pumpkin.PNG", "pumpkin-back.webp", "eye4.png", "witch 6.png", "spider-2.png",
    "ghost.png", "cat_4.png", "candy a.png", "candy B3.png", "candyc.gif",
    "thunder 2.mp3", "thunder 1.mp3", "thunder.ogg", "ghost.wav", "spider-move.wav",
    "notes.txt", "witch.mp3", "readme",
  ]);
  assertEquals(Object.keys(p.pictures).sort(), ["background", "pumpkin", "pumpkin-back"]);
  assertEquals(p.sheets.eye.frames, 4);
  assertEquals(p.sheets.witch, { file: "witch 6.png", frames: 6 });
  assertEquals(p.sheets.spider.frames, 2);
  assertEquals(p.sheets.ghost.frames, 1);
  assertEquals(p.sheets.cat.frames, 4);
  assertEquals(Object.keys(p.candy).sort(), ["a", "b", "c"]);
  assertEquals(p.candy.b.frames, 3);
  assertEquals(p.sounds.thunder.map((s: { file: string }) => s.file), ["thunder.ogg", "thunder 1.mp3", "thunder 2.mp3"]);
  assertEquals(p.sounds.ghost.length, 1);
  assert(!p.sheets.witch.file.endsWith(".mp3"), "a sound named like a sprite is not a picture");
});

Deno.test("the base theme has every picture and sound, with its settings", () => {
  const H: H128 = load(HD);
  const base = baseTheme();
  const c = H.themes.combine(base, base);
  for (const k of ["background", "pumpkin", "pumpkin-back", "eye", "witch", "spider", "ghost", "cat", "mummy", "monster"]) {
    assert(c.assets[k], `base has ${k}`);
    assertEquals(c.assets[k].owner, "base");
  }
  assertEquals(c.assets.eye.frames, 4);
  assertEquals(c.assets.spider.frames, 2);
  assertEquals(c.candy.length, 3);
  for (const k of ["spider-move", "ghost", "thunder"]) assertEquals(c.sounds[k].length, 1, k);
  assertEquals(c.sprites.cat.step, 4);
  assert(c.sprites.ghost.tint && c.sprites.candy.tint);
  assert(c.assets.pumpkin.pixelated);
  // every listed file exists
  for (const f of base.files) Deno.statSync(new URL(`themes/base/${f}`, ROOT));
});

Deno.test("a theme's own files win; anything missing comes from base, with base's settings", () => {
  const H: H128 = load(HD);
  const base = baseTheme();
  const theme = {
    folder: "Mine",
    files: ["background.png", "witch3.png", "candy a.png", "thunder 1.wav", "thunder 2.wav"],
    settings: { frameRate: 24, sprites: { witch: { step: 2 } } },
  };
  const c = H.themes.combine(theme, base);
  assertEquals(c.assets.background.owner, "Mine");
  assertEquals(c.assets.witch, { file: "witch3.png", frames: 3, owner: "Mine", pixelated: false });
  assertEquals(c.assets.pumpkin.owner, "base");
  assertEquals(c.assets["pumpkin-back"].owner, "base", "base's pumpkin keeps base's back");
  assertEquals(c.assets.cat.owner, "base");
  assertEquals(c.sprites.cat.step, 4, "base's cat keeps base's animation settings");
  assertEquals(c.sprites.witch.step, 2);
  assertEquals(c.candy.map((x: { owner: string }) => x.owner), ["Mine"], "candy comes from one theme as a set");
  assertEquals(c.sounds.thunder.length, 2);
  assertEquals(c.sounds.ghost[0].owner, "base");
  assertEquals(c.frameRate, 24);
});

Deno.test("a theme with its own pumpkin but no pumpkin-back gets one made, and base's eye areas scaled", () => {
  const H: H128 = load(HD);
  const base = baseTheme();
  const c = H.themes.combine({ folder: "Mine", files: ["pumpkin.png"], settings: null }, base);
  assertEquals(c.assets["pumpkin-back"], null);
  const bp = readPng(new URL("themes/base/pumpkin.png", ROOT));
  const eyes = H.themes.eyeAreas(c, { w: bp.width * 2, h: bp.height * 3 }, { w: bp.width, h: bp.height });
  const be = (base.settings as { eyes: { left: { x: number; y: number; w: number; h: number } } }).eyes.left;
  assertEquals(eyes.left, { x: be.x * 2, y: be.y * 3, w: be.w * 2, h: be.h * 3 });

  const own = H.themes.combine({
    folder: "Mine", files: ["pumpkin.png"],
    settings: { eyes: { left: { x: 1, y: 2, w: 3, h: 4 }, right: { x: 5, y: 6, w: 7, h: 8 } } },
  }, base);
  assertEquals(H.themes.eyeAreas(own, { w: 10, h: 10 }, { w: 10, h: 10 }).right, { x: 5, y: 6, w: 7, h: 8 });
});

Deno.test("base's eye areas sit inside the pumpkin's eye holes", () => {
  const base = baseTheme();
  const p = readPng(new URL("themes/base/pumpkin.png", ROOT));
  const eyes = (base.settings as { eyes: Record<string, { x: number; y: number; w: number; h: number }> }).eyes;
  for (const side of ["left", "right"]) {
    const r = eyes[side];
    const cx = Math.round(r.x + r.w / 2), cy = Math.round(r.y + r.h * 10 / 13);
    assertEquals(p.data[(cy * p.width + cx) * 4 + 3], 0, `${side} eye's home is in a hole`);
  }
});

function stageWith(H: H128, W: number, Hh: number) {
  const base = baseTheme();
  const c = H.themes.combine(base, base);
  const pic = (w: number, h: number, frames = 1, owner = "base") => ({ img: { naturalWidth: w, naturalHeight: h }, frames, fw: w / frames, fh: h, owner, pixelated: true });
  const theme = {
    ...c,
    images: { background: pic(1280, 800), pumpkin: pic(1208, 716), "pumpkin-back": pic(1208, 716), eye: pic(384, 84, 4), witch: pic(96, 84) },
    candyImages: [],
    baseBackground: pic(1280, 800), basePumpkin: pic(1208, 716), baseEye: pic(384, 84, 4),
    eyes: (c.settings as { eyes: unknown }).eyes,
  };
  H.stage.setTheme(theme);
  H.stage.resize(W, Hh);
  return theme;
}

Deno.test("stage: the background covers the screen; the pumpkin is centred with a 2% margin all round", () => {
  const H: H128 = load(HD);
  stageWith(H, 1920, 1080);
  assertAlmostEquals(H.stage.scaleFor("base"), 1.5);           // 1920/1280 > 1080/800
  let p = H.stage.pumpkinRect();
  const m = 0.02 * 1920;
  assertAlmostEquals(p.x + p.w / 2, 960);
  assertAlmostEquals(p.y + p.h / 2, 540);
  assert(p.x >= m - 1e-9 && p.y >= m - 1e-9 && p.x + p.w <= 1920 - m + 1e-9 && p.y + p.h <= 1080 - m + 1e-9, JSON.stringify(p));
  assert(Math.abs(p.y - m) < 1e-6 || Math.abs(p.x - m) < 1e-6, "as large as fits");
  // a small pumpkin on a big screen keeps its own size
  H.stage.theme.images.pumpkin = { img: { naturalWidth: 300, naturalHeight: 200 }, frames: 1, fw: 300, fh: 200, owner: "base", pixelated: true };
  p = H.stage.pumpkinRect();
  assertAlmostEquals(p.w, 300 * 1.5);
});

Deno.test("stage: a sprite's size setting scales it on screen", () => {
  const H: H128 = load(HD);
  const theme = stageWith(H, 1920, 1080);
  const witch = { sheet: "witch", frame: 0 };
  assertEquals(H.stage.actorSize(witch), { w: 96 * 1.5, h: 84 * 1.5 }, "100% unless set");
  theme.sprites.witch = { ...theme.sprites.witch, size: 40 };
  assertAlmostEquals(H.stage.actorSize(witch).w, 96 * 1.5 * 0.4);
  assertAlmostEquals(H.stage.actorSize(witch).h, 84 * 1.5 * 0.4);
  assertAlmostEquals(H.stage.halfSize(witch).hy, (84 * 1.5 * 0.4) / 2 / 1080);
  theme.sprites.witch.size = "junk";
  assertEquals(H.stage.actorSize(witch).w, 96 * 1.5, "a bad size counts as 100%");
  // settings carry it through, for any sprite (the spider too)
  const c = H.themes.combine({ folder: "Mine", files: ["spider2.png"], settings: { sprites: { spider: { size: 250 }, candy: { size: 30 } } } }, baseTheme());
  assertEquals(c.sprites.spider.size, 250);
  assertEquals(c.sprites.candy.size, 30);
});

Deno.test("stage: the pumpkin's and eyes' size settings (the eye areas and eyes go with the pumpkin)", () => {
  const H: H128 = load(HD);
  const theme = stageWith(H, 1920, 1080);
  const S = H.stage;
  const p0 = S.pumpkinRect(), a0 = S.eyeArea("left"), e0 = S.eyeSize(), c0 = S.eyeCentre("left");
  theme.sprites.pumpkin = { size: 50 };
  const p1 = S.pumpkinRect();
  assertAlmostEquals(p1.w, p0.w / 2);
  assertAlmostEquals(p1.x + p1.w / 2, 960, 1e-6, "still centred");
  assertAlmostEquals(S.eyeArea("left").w, a0.w / 2);
  assertAlmostEquals(S.eyeSize().w, e0.w / 2, 1e-6, "the eyes shrink with the pumpkin");
  assertAlmostEquals(S.eyeCentre("left").x - 960, (c0.x - 960) / 2, 1e-6, "and stay in their holes");
  theme.sprites.pumpkin = { size: 200 };
  assertAlmostEquals(S.pumpkinRect().w, p0.w * 2, 1e-6, "may be bigger than the screen's margin allows");
  theme.sprites.pumpkin = {};
  theme.sprites.eye = { size: 150 };
  assertAlmostEquals(S.eyeSize().w, e0.w * 1.5);
  assertAlmostEquals(S.eyeSize().h, e0.h * 1.5);
  assertEquals(S.eyeArea("left"), a0, "the eye's box doesn't change");
  // an eye from another theme than the pumpkin (sized by base's eye-to-area ratio) takes its size setting too
  theme.images.eye = { ...theme.images.eye, owner: "Mine" };
  const other = S.eyeSize().w;
  theme.sprites.eye = {};
  assertAlmostEquals(S.eyeSize().w * 1.5, other);
  // settings carry them through
  const c = H.themes.combine({ folder: "Mine", files: ["pumpkin.png"], settings: { sprites: { pumpkin: { size: 80 }, eye: { size: 120 } } } }, baseTheme());
  assertEquals(c.sprites.pumpkin.size, 80);
  assertEquals(c.sprites.eye.size, 120);
});

Deno.test("stage: C128 eye positions map onto the eye areas (home, both ends, right eye offset)", () => {
  const H: H128 = load(HD);
  const theme = stageWith(H, 1280, 800);
  const S = H.stage, E = S.EYE;
  const area = S.eyeArea("left");
  const r = theme.eyes.left;
  assertAlmostEquals(area.w, r.w);                             // scale 1 at 1280x800
  const at = (x: number, y: number) => { S.eyes.left = { x, y }; return S.eyeCentre("left"); };
  let c = at(E.homeX, E.homeY);
  assertAlmostEquals(c.x, area.x + area.w / 2);
  assertAlmostEquals(c.y, area.y + area.h * 10 / 13);
  c = at(E.minX, E.minY);
  assertAlmostEquals(c.x, area.x); assertAlmostEquals(c.y, area.y);
  c = at(E.maxX, E.maxY);
  assertAlmostEquals(c.x, area.x + area.w); assertAlmostEquals(c.y, area.y + area.h);
  S.eyes.right = { x: E.homeX + S.RIGHT_EYE_OFFSET, y: E.homeY };
  const right = S.eyeArea("right");
  assertAlmostEquals(S.eyeCentre("right").x, right.x + right.w / 2);
});

Deno.test("stage: eye frames follow the eye state", () => {
  const H: H128 = load(HD);
  const S = H.stage;
  const f = (red: boolean, pupil: boolean) => { S.eyes.red = red; S.eyes.pupil = pupil; return S.eyeFrame(); };
  assertEquals([f(false, false), f(false, true), f(true, false), f(true, true)], [0, 1, 2, 3]);
});

Deno.test("stage: animation on ones advances every tick, on fours every fourth; motion is per second", () => {
  const H: H128 = load(HD);
  const theme = stageWith(H, 1280, 800);
  theme.images.cat = { img: { naturalWidth: 768, naturalHeight: 84 }, frames: 4, fw: 192, fh: 84, owner: "base", pixelated: true };
  theme.images.ghost = { img: { naturalWidth: 384, naturalHeight: 84 }, frames: 4, fw: 96, fh: 84, owner: "base", pixelated: true };
  theme.sprites.ghost.step = 1;
  const S = H.stage;
  const cat = S.add("cat", "cat", { visible: true, animate: true });
  const ghost = S.add("ghost", "ghost", { visible: true, animate: true, vx: 0.5, spin: 90 });
  for (let i = 0; i < 4; i++) S.animTick();
  assertEquals(cat.frame, 1, "cat (base: on fours)");
  assertEquals(ghost.frame, 0, "ghost wrapped round its 4 frames");
  for (let i = 0; i < 60; i++) S.step(1 / 60);
  assertAlmostEquals(ghost.x, 0.5);
  assertAlmostEquals(ghost.rotation, 90);
});
