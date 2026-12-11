/**
 * HD animated GIFs: decoding whole frames (disposal, transparency,
 * interlacing, long pictures), and playing them on their own timing.
 */
import { assert, assertEquals } from "jsr:@std/assert@1";
import { load, mulberry32, type H128 } from "./lib/load.ts";
import { encodeGif } from "./lib/gif.ts";

const HD = ["hd/js/gif.js", "hd/js/cutout.js", "hd/js/themes.js"];
const PAL = [[0, 0, 0], [255, 0, 0], [0, 0, 255], [0, 255, 0]];
const px = (rgba: Uint8ClampedArray, w: number, x: number, y: number) => Array.from(rgba.subarray((y * w + x) * 4, (y * w + x) * 4 + 4));
const RED = [255, 0, 0, 255], BLUE = [0, 0, 255, 255], GREEN = [0, 255, 0, 255], CLEAR = [0, 0, 0, 0];

Deno.test("GIF frames: whole pictures with their delays", () => {
  const H: H128 = load(HD);
  const gif = encodeGif(4, 3, PAL, [
    { w: 4, h: 3, indices: new Uint8Array(12).fill(1), delayCs: 20 },
    { w: 4, h: 3, indices: new Uint8Array(12).fill(2), delayCs: 5 },
    { w: 4, h: 3, indices: new Uint8Array(12).fill(3), delayCs: 0 },
  ]);
  const d = H.gif.decode(gif);
  assertEquals([d.width, d.height, d.frames.length], [4, 3, 3]);
  assertEquals(d.frames.map((f: { delay: number }) => f.delay), [200, 50, 100], "no delay shows for 0.1 s, as in browsers");
  assertEquals(px(d.frames[0].rgba, 4, 3, 2), RED);
  assertEquals(px(d.frames[1].rgba, 4, 0, 0), BLUE);
  assertEquals(px(d.frames[2].rgba, 4, 2, 1), GREEN);
});

Deno.test("GIF frames: smaller frames drawn over the last, cleared or put back as the GIF says", () => {
  const H: H128 = load(HD);
  const W = 6, Ht = 6;
  const gif = encodeGif(W, Ht, PAL, [
    { w: W, h: Ht, indices: new Uint8Array(W * Ht).fill(1) },                       // red all over
    { x: 1, y: 1, w: 2, h: 2, indices: new Uint8Array([2, 0, 2, 2]), transparent: 0, disposal: 3 }, // blue patch, one clear pixel; then put back
    { x: 3, y: 3, w: 2, h: 2, indices: new Uint8Array(4).fill(3), disposal: 2 },    // green patch, then cleared
    { x: 0, y: 0, w: 1, h: 1, indices: new Uint8Array([2]) },
  ]);
  const f = H.gif.decode(gif).frames.map((x: { rgba: Uint8ClampedArray }) => x.rgba);
  assertEquals(px(f[1], W, 1, 1), BLUE);
  assertEquals(px(f[1], W, 2, 1), RED, "a clear pixel shows what was there");
  assertEquals(px(f[2], W, 1, 1), RED, "the blue patch was put back to red");
  assertEquals(px(f[2], W, 4, 4), GREEN);
  assertEquals(px(f[3], W, 4, 4), CLEAR, "the green patch was cleared");
  assertEquals(px(f[3], W, 5, 5), RED);
  assertEquals(px(f[3], W, 0, 0), BLUE);
});

Deno.test("GIF frames: interlaced, and big enough to fill the code table", () => {
  const H: H128 = load(HD);
  const W = 23, Ht = 17;
  const stripes = new Uint8Array(W * Ht).map((_, i) => (Math.floor(i / W) % 3) + 1);
  const d1 = H.gif.decode(encodeGif(W, Ht, PAL, [{ w: W, h: Ht, indices: stripes, interlace: true }]));
  for (let y = 0; y < Ht; y++) assertEquals(px(d1.frames[0].rgba, W, 5, y), [RED, BLUE, GREEN][y % 3], `row ${y}`);

  const rnd = mulberry32(3);
  const N = 300;
  const noise = new Uint8Array(N * N).map(() => Math.floor(rnd() * 4));
  const d2 = H.gif.decode(encodeGif(N, N, PAL, [{ w: N, h: N, indices: noise }]));
  let wrong = 0;
  for (let i = 0; i < N * N; i++) if (d2.frames[0].rgba[i * 4] !== PAL[noise[i]][0] || d2.frames[0].rgba[i * 4 + 2] !== PAL[noise[i]][2]) wrong++;
  assertEquals(wrong, 0);
});

Deno.test("animated pictures show the frame for the time; tints and cut-outs follow", () => {
  const H: H128 = load(HD);
  const frames = ["f0", "f1", "f2"];
  const pic = { img: "f0", anim: { frames, delays: [100, 50, 200], total: 350, index: 0 } };
  const still = { img: "still" };
  const loaded = { images: { ghost: pic, background: still, witch: null }, candyImages: [] };
  const at = (ms: number) => { H.themes.animate(loaded, ms); return pic.img; };
  assertEquals([at(0), at(99), at(100), at(149), at(150), at(349), at(350), at(1150)], ["f0", "f0", "f1", "f1", "f2", "f2", "f0", "f1"]);
  assertEquals(still.img, "still");
  (pic.anim as Record<string, unknown>).view = (i: number) => `cut${i}`;
  assertEquals(at(160), "cut2", "a cut-out pumpkin shows its cut frame");
  assert(H.themes.animate(null, 0) === undefined, "no theme: nothing to do");
});

Deno.test("GIF bytes embedded by make-themes are found for pages opened from disk", () => {
  const H: H128 = load(HD);
  const bytes = encodeGif(2, 2, PAL, [{ w: 2, h: 2, indices: new Uint8Array(4).fill(1) }]);
  let bin = "";
  for (const v of bytes) bin += String.fromCharCode(v);
  H.themes.list = [{ folder: "Mine", files: ["ghost.gif"], settings: null, gifs: { "ghost.gif": btoa(bin) } }];
  assertEquals(H.themes.embeddedGif("Mine", "ghost.gif"), bytes);
  assertEquals(H.themes.embeddedGif("Mine", "witch.gif"), null);
  assertEquals(H.themes.embeddedGif("Other", "ghost.gif"), null);
});
