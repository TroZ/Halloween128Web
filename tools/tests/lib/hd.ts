/**
 * Loads the HD version headlessly: the base theme (with its real picture
 * sizes, but no pictures), a fast virtual clock that steps the stage 60 times
 * a second and its animation clock at the theme's frame rate, and a sound
 * player that records what was played.
 */
import { load, mulberry32, ROOT, type H128 } from "./load.ts";
import { readPng } from "./png.ts";

export const HD = [
  "shared/c128/timing.js", "shared/c128/sid.js",
  "hd/js/themes.js", "hd/js/stage.js", "hd/js/program.js",
];

export function baseTheme() {
  let got: Record<string, unknown> = {};
  (globalThis as Record<string, unknown>).HALLOWEEN_THEME = (s: Record<string, unknown>) => { got = s; };
  (0, eval)(Deno.readTextFileSync(new URL("themes/base/theme.js", ROOT)));
  const { files, ...settings } = got;
  return { folder: "base", files: files as string[], settings };
}

/** A loaded-theme object like themes.load() makes, with picture sizes from the files. */
export function loadedBase(H: H128) {
  const base = baseTheme();
  const c = H.themes.combine(base, base);
  const pic = (e: { file: string; frames: number; owner: string; pixelated: boolean } | null) => {
    if (!e) return null;
    const p = readPng(new URL(`themes/base/${e.file}`, ROOT));
    return { ...e, img: { naturalWidth: p.width, naturalHeight: p.height }, fw: p.width / e.frames, fh: p.height };
  };
  const images: Record<string, unknown> = {};
  for (const k of Object.keys(c.assets)) images[k] = pic(c.assets[k]);
  const theme = {
    ...c, images,
    candyImages: c.candy.map(pic),
    basePumpkin: images.pumpkin, baseBackground: images.background, baseEye: images.eye,
    eyes: (c.settings as { eyes: unknown }).eyes,
    soundUrls: { "spider-move": ["s.wav"], ghost: ["g.wav"], thunder: ["t.wav"] },
  };
  return theme;
}

export interface Played { kind: string; rate: number; t: number }

export function loadHD(seed = 1, W = 1280, Hh = 800) {
  const H: H128 = load(HD, { seed, fastClock: false });
  const S = H.stage;
  S.setTheme(loadedBase(H));
  S.resize(W, Hh);
  const played: Played[] = [];
  H.sounds = { play: (kind: string, rate = 1) => { played.push({ kind, rate, t: H.sched.vt }); return null; }, setMuted() {} };

  // fast clock: the stage steps 60 times a second of virtual time, animation at the theme's rate
  H.sched.vt = 0;
  H.sched.tiBase = 0;
  const JIFFY = 1000 / 60;
  let jiffies = 0, anim = 0;
  const onJiffy: Array<() => void> = [];
  H.sched.cost = (ms: number) => {
    H.sched.vt += ms;
    const due = Math.floor(H.sched.vt / JIFFY);
    while (jiffies < due) {
      S.step(1 / 60);
      jiffies++;
      const due2 = Math.floor((jiffies / 60) * S.theme.frameRate);
      while (anim < due2) { S.animTick(); anim++; }
      for (const fn of onJiffy) fn();
    }
    return Promise.resolve();
  };
  return { H, S, played, onJiffy };
}

class Stop extends Error {}

export interface HDStep { name: string; start: number; end: number }

/**
 * Run the HD program until `routines` routines have finished. check(step) is
 * called as each finishes (before the next starts); every jiffy, jiffy() runs.
 */
export async function runHD(seed: number, routines: number, opts: {
  setup?: (h: ReturnType<typeof loadHD>) => void;
  check?: (step: HDStep, h: ReturnType<typeof loadHD>) => void;
  jiffy?: (h: ReturnType<typeof loadHD>, current: string) => void;
} = {}) {
  const h = loadHD(seed);
  opts.setup?.(h);
  const steps: HDStep[] = [];
  let current: HDStep | null = null;
  h.onJiffy.push(() => opts.jiffy?.(h, current ? current.name : ""));
  Math.random = mulberry32(seed);
  try {
    await h.H.run((name: string) => {
      if (current) {
        current.end = h.H.sched.vt;
        steps.push(current);
        opts.check?.(current, h);
        if (steps.length >= routines) throw new Stop();
      }
      current = { name, start: h.H.sched.vt, end: 0 };
    });
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
  }
  return { ...h, steps };
}
