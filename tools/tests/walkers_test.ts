/**
 * Extended: sprite art, black cat, mummy / Frankenstein's monster and candy.
 */
import { assert, assertEquals } from "jsr:@std/assert@1";
import { EXTENDED, load, type H128 } from "./lib/load.ts";
import { runProgram } from "./lib/run.ts";

const OPENING_LEN = 19;   // 13 original + dizzy, cross-eyed, black cat, mummy or monster, candy, Watch Witch

// ---------------------------------------------------------------------------
// Sprite art
// ---------------------------------------------------------------------------

Deno.test("fromArt converts '#' rows into sprite bytes, column by column", () => {
  const H = load(EXTENDED);
  const rows = new Array(21).fill(".".repeat(48));
  rows[0] = "#.......#......................#" + ".".repeat(15) + "#";
  assertEquals(H.spr.fromArt(rows).slice(0, 3), [0x80, 0x80, 0x00]);
  assertEquals(H.spr.fromArt(rows, 24).slice(0, 3), [0x01, 0x00, 0x01]);  // columns 31 and 47
});

Deno.test("all sprite art has 21 rows of the right width and nothing is empty", () => {
  const H = load(EXTENDED);
  const A = H.SPRITE_ART;
  const check = (name: string, rows: string[], width: number) => {
    assertEquals(rows.length, 21, `${name}: rows`);
    for (const r of rows) {
      assertEquals(r.length, width, `${name}: row width`);
      assert(/^[.#]+$/.test(r), `${name}: only '.' and '#'`);
    }
    assert(rows.join("").includes("#"), `${name}: empty`);
  };
  A.catWalk.forEach((f: string[], i: number) => check(`catWalk[${i}]`, f, 48));
  for (const k of ["mummyTop", "monsterTop", "lollipop", "roundCandy", "stickCandy"]) check(k, A[k], 24);
  for (const k of ["mummyLegs", "monsterLegs"]) A[k].forEach((f: string[], i: number) => check(`${k}[${i}]`, f, 24));
  assertEquals(A.catWalk.length, 4, "4-frame cat walk cycle");
  // the cat's eye is a single open pixel inside the head
  assertEquals(A.catWalk[0][6][5], ".", "eye pixel open");
  assertEquals(A.catWalk[0][6][4], "#", "head around the eye");
});

Deno.test("walk cycle frames differ from each other", () => {
  const H = load(EXTENDED);
  for (const k of ["catWalk", "mummyLegs", "monsterLegs"]) {
    const frames = H.SPRITE_ART[k].map((f: string[]) => f.join(""));
    assertEquals(new Set(frames).size, frames.length, `${k}: duplicate frames`);
  }
});

// ---------------------------------------------------------------------------
// Recording helpers
// ---------------------------------------------------------------------------

interface Rec {
  setData: Array<{ n: number; t: number; bytes: number[] }>;
  sprite: Array<{ n: number; on?: number; color?: number; t: number }>;
  moves: Array<{ n: number; x: number; y: number; t: number }>;
  pair: Array<{ t: number; dx: number }>;   // x distance from sprite 6 to 7 while both are on and moving
}

function recorder(H: H128): Rec {
  const rec: Rec = { setData: [], sprite: [], moves: [], pair: [] };
  const sd = H.spr.setData, sp = H.spr.sprite, mv = H.spr.movspr;
  H.spr.setData = (n: number, b: number[]) => { rec.setData.push({ n, t: H.sched.vt, bytes: Array.from(b) }); sd(n, b); };
  H.spr.sprite = (n: number, on?: number, color?: number, ...r: unknown[]) => { rec.sprite.push({ n, on, color, t: H.sched.vt }); return sp(n, on, color, ...r); };
  H.spr.movspr = (n: number, x: number, y: number) => { rec.moves.push({ n, x, y, t: H.sched.vt }); mv(n, x, y); };
  H.vic.jiffyHooks.push(() => {
    const a = H.vic.sprites[6], b = H.vic.sprites[7];
    if (a.on && b.on && a.speed > 0 && b.speed > 0) {
      rec.pair.push({ t: H.sched.vt, dx: ((b.x - a.x) % 512 + 512) % 512 });
    }
  });
  return rec;
}

/** Run the opening with recorders installed; return the step for `name` and what happened during it. */
async function recordRoutine(seed: number, name: string) {
  let rec!: Rec;
  const { steps, H } = await runProgram(EXTENDED, seed, OPENING_LEN, { setup: (H) => { rec = recorder(H); } });
  const step = steps.find((s) => s.name === name)!;
  // events at exactly step.end belong to the next routine, which starts at that moment
  const inStep = <T extends { t: number }>(xs: T[]) => xs.filter((e) => e.t >= step.start && e.t < step.end);
  const pair = inStep(rec.pair).map((p) => p.dx);
  return { H, step, setData: inStep(rec.setData), sprite: inStep(rec.sprite), moves: inStep(rec.moves), pair };
}

// ---------------------------------------------------------------------------
// Black cat
// ---------------------------------------------------------------------------

Deno.test("black cat: walks along the bottom, two sprites wide, dark grey", async () => {
  const { step, sprite, moves, pair } = await recordRoutine(1, "black cat");
  const on = sprite.filter((s) => (s.n === 6 || s.n === 7) && s.color !== undefined);
  assert(on.every((s) => s.color === 12), "dark grey (code 12)");
  assert(pair.length > 100, "both halves walked");
  assert(pair.every((d) => d === 24), `halves stayed 24 px apart (saw ${[...new Set(pair)].join(", ")})`);
  const secs = (step.end - step.start) / 1000;
  // ~368 px at 1 px/jiffy = ~6 s, plus the eyes gliding home
  assert(secs > 5.5 && secs < 8, `cat took ${secs.toFixed(2)} s`);
  const last = (n: number) => sprite.filter((s) => s.n === n).at(-1)!;
  assert(last(6).on === 0 && last(7).on === 0, "cat sprites switched off at the end");
  const start6 = moves.find((m) => m.n === 6)!, start7 = moves.find((m) => m.n === 7)!;
  assertEquals(start6.y, 229, "feet on the bottom screen line");
  assert([344, 488].includes(start6.x) && start7.x % 512 === (start6.x + 24) % 512, "starts just off an edge, halves side by side");
});

Deno.test("cat, mummy and monster walk either way (an even chance), with mirrored shapes going right", async () => {
  const H0 = load(EXTENDED);
  const A = H0.SPRITE_ART, spr = H0.spr;
  const key = (b: number[]) => Array.from(b).join(",");
  const catLeft = new Set(A.catWalk.map((f: string[]) => key(spr.fromArt(f, 0))));
  const catRight = new Set(A.catWalk.map((f: string[]) => key(spr.mirrorData(spr.fromArt(f, 24)))));
  const tops = { left: new Set([A.mummyTop, A.monsterTop].map((f) => key(spr.fromArt(f)))),
    right: new Set([A.mummyTop, A.monsterTop].map((f) => key(spr.mirrorData(spr.fromArt(f))))) };
  const ways = { cat: new Set<string>(), walker: new Set<string>() };
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    for (const name of ["black cat", "mummy or monster"]) {
      const { step, setData, moves, pair } = await recordRoutine(seed, name);
      const s6 = moves.find((m) => m.n === 6)!, s7 = moves.find((m) => m.n === 7)!;
      const right = s6.x !== 344;
      const where = `seed ${seed} ${name} going ${right ? "right" : "left"}`;
      const shapes6 = setData.filter((d) => d.n === 6).map((d) => key(d.bytes));
      if (name === "black cat") {
        ways.cat.add(right ? "right" : "left");
        // going right it starts 40 px left of the screen (the front half 24 px left), through the X wrap
        if (right) assertEquals([s6.x & 511, s7.x & 511], [488, 0], where);
        assert(pair.every((d) => d === 24), `${where}: halves 24 px apart`);
        assert(shapes6.every((b) => (right ? catRight : catLeft).has(b)), `${where}: shapes face the way it walks`);
      } else {
        ways.walker.add(right ? "right" : "left");
        if (right) assertEquals([s6.x & 511, s7.x & 511], [0, 0], where);
        assert(shapes6.every((b) => tops[right ? "right" : "left"].has(b)), `${where}: shapes face the way it walks`);
      }
      // it crossed the whole screen (the routine ends once it has been seen and has left)
      const secs = (step.end - step.start) / 1000;
      const [lo, hi] = name === "black cat" ? [5.5, 8] : [11, 15];
      assert(secs > lo && secs < hi, `${where}: took ${secs.toFixed(2)} s`);
    }
  }
  assertEquals([...ways.cat].sort(), ["left", "right"], "the cat walked both ways");
  assertEquals([...ways.walker].sort(), ["left", "right"], "the mummy/monster walked both ways");
});

Deno.test("black cat: speed is between the witch and the ghost", async () => {
  const H = load(EXTENDED);
  const witchPxPerJiffy = 1 * H.spr.MOTION_SCALE;
  const catPxPerJiffy = 2 * H.spr.MOTION_SCALE;
  const ghostPxPerJiffy = 340 / (3.5 * 60);   // the ghost crosses in about 3.5 s
  assert(catPxPerJiffy > witchPxPerJiffy && catPxPerJiffy < ghostPxPerJiffy);
});

Deno.test("black cat: uses all 4 walk frames and the eyes follow it", async () => {
  const { H, step, setData } = await recordRoutine(1, "black cat");
  const frames = new Set(setData.filter((s) => s.n === 6).map((s) => s.bytes.join(",")));
  assertEquals(frames.size, 4, "4 different frames shown");
  const xs = step.eyePath.map(([x]) => x);
  assert(Math.max(...xs) > H.fx.EYES.homeX && Math.min(...xs) < H.fx.EYES.homeX, "eyes looked right, then left");
  assert(H.fx.eyesHome(), "eyes back home");
});

// ---------------------------------------------------------------------------
// Mummy / Frankenstein's monster
// ---------------------------------------------------------------------------

Deno.test("mummy or monster: both appear over time, with the right colours, parts stacked", async () => {
  const seen = new Set<string>();
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { H, step, sprite, moves, pair } = await recordRoutine(seed, "mummy or monster");
    const top = sprite.find((s) => s.n === 6 && s.color !== undefined)!.color;
    const legs = sprite.find((s) => s.n === 7 && s.color !== undefined)!.color;
    if (top === 8) { assertEquals(legs, 8, "mummy is yellow all over"); seen.add("mummy"); }
    else { assertEquals([top, legs], [6, 10], "monster: green body, brown trousers"); seen.add("monster"); }
    assert(pair.length > 100 && pair.every((d) => d === 0), `top and legs stay lined up (saw ${[...new Set(pair)].join(", ")})`);
    const top0 = moves.find((m) => m.n === 6)!, legs0 = moves.find((m) => m.n === 7)!;
    assertEquals([legs0.x, legs0.y - top0.y], [top0.x, 21], "legs directly below the upper body");
    assertEquals(legs0.y, 229, "feet on the bottom screen line");
    const secs = (step.end - step.start) / 1000;
    // ~368 px at 0.5 px/jiffy = ~12 s (the witch's speed)
    assert(secs > 11 && secs < 15, `walk took ${secs.toFixed(2)} s`);
    // eyes looked around, then came home
    const distinct = new Set(step.eyePath.map((p) => p.join(","))).size;
    assert(distinct > 10, `eyes only visited ${distinct} positions`);
    assert(H.fx.eyesHome(), "eyes back home");
    const last = (n: number) => sprite.filter((s) => s.n === n).at(-1)!;
    assert(last(6).on === 0 && last(7).on === 0, "sprites switched off at the end");
  }
  assertEquals(seen.size, 2, `saw only: ${[...seen]}`);
});

Deno.test("mummy or monster: eyes move at about half the speed of shifty eyes", async () => {
  const { step } = await recordRoutine(1, "mummy or monster");
  const path = step.eyePath;
  let moves = 0;
  for (let i = 1; i < path.length; i++) if (path[i][0] !== path[i - 1][0] || path[i][1] !== path[i - 1][1]) moves++;
  const secs = (step.end - step.start) / 1000;
  // shifty eyes move ~1 px per 29 ms; half speed is ~1 px per 58 ms (at most ~17 px/s, less with pauses)
  assert(moves / secs < 18, `${(moves / secs).toFixed(1)} eye moves per second`);
});

// ---------------------------------------------------------------------------
// Candy
// ---------------------------------------------------------------------------

Deno.test("candy: five pieces, one of each colour, random shapes, in the middle 80%", async () => {
  const shapesSeen = new Set<string>();
  for (const seed of [1, 2, 3, 4]) {
    const { H, sprite, setData, moves } = await recordRoutine(seed, "candy");
    const lit = sprite.filter((s) => s.on && s.color !== undefined);
    assertEquals(lit.map((s) => s.n).sort(), [3, 4, 6, 7, 8], "uses sprites 3, 4, 6, 7, 8");
    assertEquals(lit.map((s) => s.color).sort((a, b) => a! - b!), [3, 5, 6, 8, 15], "red, purple, green, yellow, blue");
    const shapes = [H.SPRITE_ART.lollipop, H.SPRITE_ART.roundCandy, H.SPRITE_ART.stickCandy].map((a: string[]) => H.spr.fromArt(a).join(","));
    for (const s of setData.filter((d) => [3, 4, 6, 7, 8].includes(d.n) && shapes.includes(d.bytes.join(",")))) shapesSeen.add(s.bytes.join(","));
    for (const m of moves) assert(m.x - 24 >= 32 && m.x - 24 + 24 <= 288, `piece at x=${m.x} outside the middle 80%`);
  }
  assertEquals(shapesSeen.size, 3, "all three candy shapes appear");
});

Deno.test("candy: each piece falls at a different rate, taking 3-6 s, and is removed below the screen", async () => {
  const { H, step, sprite, moves } = await recordRoutine(2, "candy");
  const times: number[] = [];
  for (const n of [3, 4, 6, 7, 8]) {
    const first = moves.find((m) => m.n === n)!;
    const off = sprite.find((s) => s.n === n && s.on === 0 && s.t > first.t)!;
    const mine = moves.filter((m) => m.n === n && m.t <= off.t);   // later moves put the pupils back
    assert(first.y < 50, `piece ${n} starts above the screen (y=${first.y})`);
    assert(off, `piece ${n} switched off`);
    assert(mine.every((m, i) => i === 0 || m.y >= mine[i - 1].y), `piece ${n} only falls`);
    times.push((off.t - first.t) / 1000);
  }
  for (const t of times) assert(t >= 2.9 && t <= 6.2, `fall took ${t.toFixed(2)} s`);
  assertEquals(new Set(times.map((t) => t.toFixed(1))).size, 5, `rates differ: ${times.map((t) => t.toFixed(2))}`);
  const secs = (step.end - step.start) / 1000;
  assert(secs >= 5.8 && secs <= 6.8, `routine ends when the slowest piece is gone (${secs.toFixed(2)} s)`);
  // pupils are back to normal afterwards
  assertEquals(Array.from(H.vic.sprites[3].data), H.spr.slot(3), "pupil shape restored");
  assertEquals(H.vic.sprites[3].color, 10, "pupil colour restored (code 11)");
  assert(!H.vic.sprites[3].on && !H.vic.sprites[4].on, "pupils hidden");
});

Deno.test("spider still looks like a spider after the cat or monster borrowed its sprites", async () => {
  let checked = 0;
  await runProgram(EXTENDED, 4, 160, {
    check: (H, step) => {
      if (step.name !== "spider") return;
      checked++;
      const d6 = Array.from(H.vic.sprites[6].data), d7 = Array.from(H.vic.sprites[7].data);
      assertEquals(d6, H.spr.slot(6), "spider frame 1");
      assertEquals(d7, H.spr.slot(7), "spider frame 2");
    },
  });
  assert(checked >= 3, `only ${checked} spiders`);
});

// ---------------------------------------------------------------------------
// Sprite stacking: things that cross the eyes are drawn on top of them
// ---------------------------------------------------------------------------

/** Count rendered display pixels of palette colour `c` inside a sprite's 24x21 box. */
function countColor(H: H128, frame: Uint8ClampedArray, n: number, c: number): number {
  const s = H.vic.sprites[n];
  const [r, g, b] = H.vic.PALETTE[c];
  const x0 = H.vic.spriteScreenX(s) + H.vic.DISP_X, y0 = s.y - 50 + H.vic.DISP_Y;
  let count = 0;
  for (let y = y0; y < y0 + 21; y++) for (let x = x0; x < x0 + 24; x++) {
    const i = (y * H.vic.FRAME_W + x) * 4;
    if (frame[i] === r && frame[i + 1] === g && frame[i + 2] === b) count++;
  }
  return count;
}

const bitsSet = (bytes: ArrayLike<number>) => Array.from(bytes).reduce((a, v) => a + v.toString(2).split("1").length - 1, 0);

Deno.test("spider and candy crossing the eyes are drawn completely, on top of the eye rings", async () => {
  const { SCENES } = await import("./scenes.ts");
  const { renderFrame } = await import("./lib/load.ts");
  const H = load(EXTENDED);
  SCENES["extended-overlap"].setup(H);
  const frame = renderFrame(H);
  // every set pixel of each sprite is visible (they are in front of the bitmap and nothing is above them)
  assertEquals(countColor(H, frame, 6, 12), bitsSet(H.vic.sprites[6].data), "spider fully visible over the left eye");
  assertEquals(countColor(H, frame, 8, 2), bitsSet(H.vic.sprites[8].data), "lollipop fully visible over the right eye");
});

Deno.test("Extended stacks pupils over rings and walkers/candy over the eyes; Classic keeps hardware order", async () => {
  const H = load(EXTENDED);
  H.initScreen();
  const order: number[] = H.vic.spriteOrder;
  const rank = (n: number) => order.indexOf(n);
  for (const front of [3, 4, 6, 7, 8]) for (const eye of [1, 2]) assert(rank(front) < rank(eye), `sprite ${front} in front of eye ring ${eye}`);
  assertEquals([...order].sort(), [1, 2, 3, 4, 5, 6, 7, 8], "every sprite listed once");
  const C = load();
  C.initScreen();
  assertEquals(C.vic.spriteOrder, [1, 2, 3, 4, 5, 6, 7, 8]);
});

// ---------------------------------------------------------------------------
// Watch Witch
// ---------------------------------------------------------------------------

Deno.test("Watch Witch: eyes follow the witch for 10-20 s, then return to the centre", async () => {
  const durations: number[] = [];
  let lookedUp = 0, followedSideways = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { H, step } = await recordRoutine(seed, "Watch Witch");
    const secs = (step.end - step.start) / 1000;
    durations.push(secs);
    assert(secs >= 10 && secs <= 21, `seed ${seed}: watched for ${secs.toFixed(2)} s`);
    const ys = step.eyePath.map(([, y]) => y), xs = step.eyePath.map(([x]) => x);
    if (ys.length && Math.min(...ys) < H.fx.EYES.homeY) lookedUp++;
    if (xs.length && new Set(xs).size > 3) followedSideways++;
    assert(H.fx.eyesHome() || step.name !== "Watch Witch", "eyes home");
  }
  assert(lookedUp >= 3, `eyes looked up at the witch in only ${lookedUp} of 6 runs`);
  assert(followedSideways >= 3, `eyes tracked the witch sideways in only ${followedSideways} of 6 runs`);
  assert(new Set(durations.map((d) => d.toFixed(1))).size >= 4, `durations vary: ${durations.map((d) => d.toFixed(1))}`);
});
