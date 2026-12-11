/**
 * HD pumpkin cut-out: hole shapes, outlines traced from masks, and refining
 * a rough painting to the picture's edges.
 */
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@1";
import { load, mulberry32, type H128 } from "./lib/load.ts";

const HD = ["hd/js/cutout.js", "hd/js/themes.js", "hd/js/stage.js", "hd/js/configure.js"];

/** A w x h mask from a test (x, y) => boolean at pixel centres. */
function maskOf(w: number, h: number, inside: (x: number, y: number) => boolean) {
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = inside(x + 0.5, y + 0.5) ? 1 : 0;
  return m;
}

/** Fill polygons even-odd at pixel centres. */
function fillPolys(polys: number[][][], w: number, h: number) {
  return maskOf(w, h, (px, py) => {
    let inside = false;
    for (const pts of polys) {
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
    return inside;
  });
}

/** How alike two masks are: shared pixels / pixels in either (1 = the same). */
function overlap(a: Uint8Array, b: Uint8Array) {
  let both = 0, either = 0;
  for (let i = 0; i < a.length; i++) { both += a[i] & b[i]; either += a[i] | b[i]; }
  return either ? both / either : 1;
}
const differ = (a: Uint8Array, b: Uint8Array) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);

Deno.test("hole shapes: boxes, paths, and shapes made to fit a box", () => {
  const H: H128 = load(HD);
  const C = H.cutout;
  const box = { x: 10, y: 20, w: 40, h: 30 };
  for (const shape of C.SHAPES) {
    const hole = C.shapeIn(shape, box, "left");
    assertEquals(hole.role, "left");
    assertEquals(C.shapeBounds(hole), box, `${shape} fills the box`);
    assert(/^M.*Z$/.test(C.shapePath(hole)), `${shape} has a closed path`);
  }
  assertEquals(C.shapePath({ shape: "rect", x: 1, y: 2, w: 3, h: 4 }), "M1 2H4V6H1Z");
  assertEquals(C.shapePath({ shape: "triangle", points: "0,0 10,0 5,8" }), "M0 0L10 0L5 8Z");
  assertEquals(C.shapePath({ shape: "ellipse", x: 0, y: 0, w: 20, h: 10 }), "M0 5A10 5 0 1 0 20 5A10 5 0 1 0 0 5Z");
  assertEquals(C.parsePoints(" 1,2  3.5,-4 junk 5,6"), [[1, 2], [3.5, -4], [5, 6]]);
});

Deno.test("hole shapes: grabbing corners, edges and insides, and dragging them", () => {
  const H: H128 = load(HD);
  const C = H.cutout;
  const bounds = { w: 100, h: 100 };
  const tri = { role: "right", shape: "triangle", points: "50,10 70,40 30,40" };
  assertEquals(C.hitShape(tri, 51, 11, 2), 0, "a corner");
  assertEquals(C.hitShape(tri, 69, 39, 2), 1);
  assertEquals(C.hitShape(tri, 50, 30, 2), "move");
  assertEquals(C.hitShape(tri, 10, 10, 2), null);
  assertEquals(C.dragShape(tri, 1, 5, 5, bounds).points, "50,10 75,45 30,40", "only that corner moves");
  assertEquals(C.dragShape(tri, "move", 100, 0, bounds).points, "80,10 100,40 60,40", "moved, but kept inside");
  assertEquals(C.dragShape(tri, 0, -500, 0, bounds).points, "0,10 70,40 30,40", "a corner stays inside");

  const ell = { role: "left", shape: "ellipse", x: 10, y: 10, w: 20, h: 10 };
  assertEquals(C.hitShape(ell, 10, 10, 2), "nw");
  assertEquals(C.hitShape(ell, 20, 20, 2), "s");
  assertEquals(C.hitShape(ell, 20, 15, 2), "move");
  assertEquals(C.dragShape(ell, "se", 5, 5, bounds), { ...ell, w: 25, h: 15 });
  assertEquals(C.dragShape(ell, "move", -50, 0, bounds), { ...ell, x: 0 });
});

Deno.test("cut-outs are tidied for saving; empty ones go", () => {
  const H: H128 = load(HD);
  const C = H.cutout;
  const c = C.clean({
    size: { w: 900.4, h: 600 },
    outline: "M0 0L10 0L10 10Z",
    holes: [
      { role: "left", shape: "ellipse", x: 1.234, y: 2, w: 3, h: 4 },
      { role: "nose", shape: "triangle", points: "1,1 2,2 3,1" },
      { role: "right", shape: "quad", points: "1,1 2,2 3,1" },        // three corners: not a quadrilateral
      { role: "right", shape: "star", x: 1, y: 1, w: 1, h: 1 },
      { role: "right", shape: "rect", x: 1, y: 1, w: 0, h: 1 },
    ],
  });
  assertEquals(c, {
    size: { w: 900, h: 600 },
    outline: "M0 0L10 0L10 10Z",
    holes: [
      { role: "left", shape: "ellipse", x: 1.2, y: 2, w: 3, h: 4 },
      { role: "other", shape: "triangle", points: "1,1 2,2 3,1" },
    ],
  });
  assertEquals(C.clean({ size: { w: 10, h: 10 }, outline: "", holes: [] }), null);
  assertEquals(C.clean({ outline: "M0 0L1 1Z" }), null, "a cut-out needs its picture size");
  assertEquals(C.clean(null), null);

  // the Configure Theme dialog saves it tidied, and drops an empty one
  const s = H.configure.cleanSettings({ cutout: { size: { w: 10, h: 10 }, outline: "M0 0L5 0L5 5Z", holes: [] } });
  assertEquals(s.cutout.outline, "M0 0L5 0L5 5Z");
  assert(!("cutout" in H.configure.cleanSettings({ cutout: { size: { w: 10, h: 10 } } })));
});

Deno.test("outlines traced from a mask cover exactly that mask", () => {
  const H: H128 = load(HD);
  const C = H.cutout;
  const w = 60, h = 40;
  // a rectangle traced without simplifying is exact
  const rect = maskOf(w, h, (x, y) => x > 5 && x < 25 && y > 4 && y < 30);
  const rp = C.traceOutline(rect, w, h, 0);
  assertEquals(differ(fillPolys(rp, w, h), rect), 0);
  // a disc and a ring (a hole inside), simplified, cover the same pixels near enough
  const shapes = maskOf(w, h, (x, y) => {
    const d = Math.hypot(x - 40, y - 20);
    return Math.hypot(x - 14, y - 20) < 9 || (d < 14 && d > 6);
  });
  const sp = C.traceOutline(shapes, w, h, 0.7);
  assertEquals(sp.length, 3, "disc, ring outside, ring inside");
  const back = fillPolys(sp, w, h);
  assert(overlap(back, shapes) > 0.97, `overlap ${overlap(back, shapes)}`);
  assert(back[20 * w + 40] === 0, "the ring's hole stays open");
  // pixels touching only at a corner
  const diag = maskOf(4, 4, (x, y) => (x < 1 && y < 1) || (x > 1 && x < 2 && y > 1 && y < 2));
  assertEquals(differ(fillPolys(C.traceOutline(diag, 4, 4, 0), 4, 4), diag), 0);
  // and as SVG path data, scaled to picture pixels
  assertEquals(C.outlinePath([[[0, 0], [4, 0], [4, 2]]], 2.5), "M0 0L10 0L10 5Z");
  assertEquals(C.traceOutline(new Uint8Array(w * h), w, h).length, 0);
});

Deno.test("masks: gaps inside are filled, smoothing removes specks, regions are counted", () => {
  const H: H128 = load(HD);
  const C = H.cutout;
  const w = 30, h = 20;
  const ring = maskOf(w, h, (x, y) => { const d = Math.hypot(x - 15, y - 10); return d < 8 && d > 3; });
  const filled = C.fillHoles(ring, w, h);
  assertEquals(filled[10 * w + 15], 1);
  assertEquals(filled[0], 0, "outside stays outside");
  const speck = maskOf(w, h, (x, y) => (x > 5 && x < 20 && y > 3 && y < 16) || (x > 25 && x < 26 && y > 2 && y < 3));
  const smooth = C.smoothMask(speck, w, h, 1);
  assertEquals(smooth[2 * w + 25], 0, "a one-pixel speck goes");
  assertEquals(smooth[10 * w + 12], 1);
  assertEquals(C.regions(speck, w, h, 1).count, 2);
  const d = C.distanceTo(maskOf(w, h, (x) => x < 10), w, h, 1);
  assertEquals(d[5 * w + 9], 1);
  assertAlmostEquals(d[5 * w + 2], 8, 0.01);
});

/** A test picture: an orange pumpkin with a dark carved eye on a noisy night sky with a green bush. */
function picture(w: number, h: number) {
  const rnd = mulberry32(5);
  const rgba = new Uint8ClampedArray(w * h * 4);
  const truth = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = i * 4;
    const ex = (x + 0.5 - w / 2) / (w * 0.32), ey = (y + 0.5 - h * 0.55) / (h * 0.36);
    const pumpkin = ex * ex + ey * ey < 1;
    const eye = Math.hypot(x - w * 0.4, y - h * 0.45) < h * 0.08;
    const bush = Math.hypot(x - w * 0.12, y - h) < h * 0.3;
    let c: number[];
    if (pumpkin && eye) c = [45, 15, 5];
    else if (pumpkin) c = [230 - Math.abs(Math.sin(ex * 5)) * 50, 115, 20];
    else if (bush) c = [25, 100, 35];
    else c = [35, 30, 80 + (y / h) * 30];
    for (let k = 0; k < 3; k++) rgba[j + k] = c[k] + (rnd() - 0.5) * 30;
    rgba[j + 3] = 255;
    truth[i] = pumpkin ? 1 : 0;
  }
  return { rgba, truth };
}

Deno.test("refining a rough painting finds the pumpkin's edge", () => {
  const H: H128 = load(HD);
  const C = H.cutout;
  const w = 200, h = 140;
  const { rgba, truth } = picture(w, h);
  // painted carelessly: too far out on one side, short on the other, skipping the carved eye
  const painted = maskOf(w, h, (x, y) => {
    const ex = (x - w / 2 - 5) / (w * 0.32), ey = (y - h * 0.55 + 3) / (h * 0.33);
    return ex * ex + ey * ey < 1 && Math.hypot(x - w * 0.4, y - h * 0.45) > h * 0.1;
  });
  const before = overlap(painted, truth);
  const out = C.refine(rgba, painted, w, h, { band: 12, smooth: 1 });
  const after = overlap(out, truth);
  assert(before < 0.92, `the painting is rough (${before})`);
  assert(after > 0.98, `refined: ${after}`);
  assertEquals(out[Math.round(h * 0.45) * w + Math.round(w * 0.4)], 1, "the carved eye is part of the pumpkin");
  assertEquals(out[(h - 3) * w + 8], 0, "the bush isn't");

  // leaning one way or the other moves the edge where it's unsure
  const count = (m: Uint8Array) => m.reduce((n, v) => n + v, 0);
  const more = C.refine(rgba, painted, w, h, { band: 12, smooth: 1, bias: 30 });
  const less = C.refine(rgba, painted, w, h, { band: 12, smooth: 1, bias: -30 });
  assert(count(more) > count(out) && count(less) < count(out), "bias leans to pumpkin or background");

  // clear pixels are never pumpkin; nothing painted gives nothing
  const clear = new Uint8ClampedArray(rgba);
  for (let i = 0; i < w * h; i++) if (i % w < w / 2) clear[i * 4 + 3] = 0;
  const half = C.refine(clear, painted, w, h, { band: 12 });
  assert((half as Uint8Array).every((v: number, i: number) => !v || i % w >= w / 2));
  assertEquals(count(C.refine(rgba, new Uint8Array(w * h), w, h)), 0);
});
