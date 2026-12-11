/*
 * themes.js - HD: finds the themes (themes/themes.js, made by make-themes),
 * works out each theme's pictures and sounds from their file names, fills
 * in anything missing from the base theme, and loads them.
 *
 * Pages opened from disk can't list folders or fetch files, so pictures load
 * as <img>, sounds as <audio>, and settings from theme.js (which calls
 * HALLOWEEN_THEME({...})) or from the list made by make-themes.
 */
(function (H) {
  'use strict';

  const THEME_DIR = '../themes/';
  const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'bmp']);
  const SOUND_EXT = new Set(['mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'webm']);
  const PICTURES = ['background', 'pumpkin-back', 'pumpkin'];             // single pictures
  const SHEETS = ['eye', 'witch', 'spider', 'ghost', 'cat', 'mummy', 'monster'];
  const SOUNDS = ['spider-move', 'ghost', 'thunder'];
  // pictures with settings ("sprites" in the settings; the pumpkin and eye have only a size)
  const WALKERS = ['witch', 'ghost', 'cat', 'mummy', 'monster', 'candy', 'spider', 'pumpkin', 'eye'];

  /** Settings a theme gets for anything it doesn't say. */
  const DEFAULTS = {
    frameRate: 30,          // animation frames per second ("ones")
    pixelated: false,       // draw this theme's pictures with square pixels when scaled
    sprites: {
      witch: { facing: 'right', step: 1 },
      ghost: { facing: 'left', step: 1, tint: true },
      cat: { facing: 'left', step: 1 },
      mummy: { facing: 'left', step: 1 },
      monster: { facing: 'left', step: 1 },
      candy: { step: 1, tint: false },
      spider: {},
      pumpkin: {},
      eye: {},
    },
    // any of them may also have "size": a percentage of its picture's size on
    // screen (100 = as drawn against the background; the eyes are sized
    // against the pumpkin, and grow and shrink with it)
  };

  const cmp = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

  /**
   * What a theme's files are: {pictures, sheets, candy, sounds}. Sprite sheet
   * names end with their frame count ("witch4.png", "witch 4.png"); no number
   * is one frame. Sounds may be numbered ("thunder 2.wav") for several.
   */
  function parseFiles(files) {
    const out = { pictures: {}, sheets: {}, candy: {}, sounds: {} };
    const picRe = /^(background|pumpkin-back|pumpkin)$/i;
    const sheetRe = new RegExp(`^(${SHEETS.join('|')})(?:[ _-]?(\\d+))?$`, 'i');
    const candyRe = /^candy[ _-]?([a-z])(?:[ _-]?(\d+))?$/i;
    const soundRe = /^(spider-move|ghost|thunder)(?:[ _-]?(\d+))?$/i;
    for (const file of [...(files || [])].sort(cmp)) {
      const dot = file.lastIndexOf('.');
      if (dot <= 0) continue;
      const base = file.slice(0, dot).trim(), ext = file.slice(dot + 1).toLowerCase();
      let m;
      if (IMAGE_EXT.has(ext)) {
        if ((m = base.match(picRe))) {
          const key = m[1].toLowerCase();
          if (!out.pictures[key]) out.pictures[key] = { file, frames: 1 };
        } else if ((m = base.match(sheetRe))) {
          const key = m[1].toLowerCase();
          if (!out.sheets[key]) out.sheets[key] = { file, frames: Math.max(1, parseInt(m[2] || '1', 10)) };
        } else if ((m = base.match(candyRe))) {
          const key = m[1].toLowerCase();
          if (!out.candy[key]) out.candy[key] = { file, frames: Math.max(1, parseInt(m[2] || '1', 10)) };
        }
      } else if (SOUND_EXT.has(ext) && (m = base.match(soundRe))) {
        const key = m[1].toLowerCase();
        (out.sounds[key] ||= []).push({ file, n: m[2] ? parseInt(m[2], 10) : 0 });
      }
    }
    for (const key of Object.keys(out.sounds)) {
      out.sounds[key] = out.sounds[key].sort((a, b) => a.n - b.n).map((s) => ({ file: s.file }));
    }
    return out;
  }

  /** Settings with the defaults filled in (sprite settings merged one sprite at a time). */
  function withDefaults(settings) {
    const s = settings || {};
    const sprites = {};
    for (const k of WALKERS) sprites[k] = { ...DEFAULTS.sprites[k], ...((s.sprites || {})[k] || {}) };
    return { ...DEFAULTS, ...s, sprites };
  }

  /**
   * Combine a theme with the base theme. `theme` and `base` are
   * {folder, files, settings}. Each picture, sprite sheet and sound comes from
   * the theme when it has one, otherwise from base ("owner" says which).
   * Candy comes from one theme as a set.
   */
  function combine(theme, base) {
    const t = parseFiles(theme.files), b = parseFiles(base.files);
    const ts = withDefaults(theme.settings), bs = withDefaults(base.settings);
    const own = (folder, entry) => (entry ? { ...entry, owner: folder } : null);
    const pick = (group, key) => own(theme.folder, t[group][key]) || own(base.folder, b[group][key]);
    const settingsOf = (owner) => (owner === theme.folder ? ts : bs);

    const assets = {};
    for (const k of PICTURES) assets[k] = pick('pictures', k);
    for (const k of SHEETS) assets[k] = pick('sheets', k);
    // A theme with its own pumpkin but no pumpkin-back gets one made from the pumpkin (not base's, which won't fit).
    if (assets.pumpkin && assets.pumpkin.owner === theme.folder && !t.pictures['pumpkin-back']) assets['pumpkin-back'] = null;

    const candySrc = Object.keys(t.candy).length ? [theme.folder, t.candy] : [base.folder, b.candy];
    const candy = Object.keys(candySrc[1]).sort().map((k) => ({ ...candySrc[1][k], owner: candySrc[0], letter: k }));

    const sounds = {};
    for (const k of SOUNDS) {
      const list = (t.sounds[k] && t.sounds[k].length) ? [theme.folder, t.sounds[k]] : [base.folder, b.sounds[k] || []];
      sounds[k] = list[1].map((s) => ({ ...s, owner: list[0] }));
    }

    // Animation settings follow the theme that drew the sprite, unless this theme sets them.
    const sprites = {};
    for (const k of WALKERS) {
      const owner = k === 'candy' ? candySrc[0] : (assets[k] ? assets[k].owner : base.folder);
      sprites[k] = { ...settingsOf(owner).sprites[k], ...(((theme.settings || {}).sprites || {})[k] || {}) };
    }
    for (const k of Object.keys(assets)) if (assets[k]) assets[k].pixelated = !!settingsOf(assets[k].owner).pixelated;
    for (const c of candy) c.pixelated = !!settingsOf(c.owner).pixelated;

    return {
      folder: theme.folder,
      name: ts.name || theme.folder,
      frameRate: Math.max(1, Number(ts.frameRate) || DEFAULTS.frameRate),
      settings: ts,
      baseSettings: bs,
      assets, candy, sounds, sprites,
    };
  }

  /**
   * Eye areas in pumpkin picture pixels: the theme's own settings, or (for a
   * theme with its own pumpkin but no eye settings) base's scaled to its
   * pumpkin, or base's. pumpkinSize / basePumpkinSize: {w, h} of the pictures.
   */
  function eyeAreas(combined, pumpkinSize, basePumpkinSize) {
    const own = combined.assets.pumpkin && combined.assets.pumpkin.owner === combined.folder;
    const theirs = combined.settings.eyes;
    if (theirs && theirs.left && theirs.right) {
      return { left: theirs.left, right: theirs.right, home: theirs.home || combined.baseSettings.eyes.home };
    }
    const be = combined.baseSettings.eyes;
    if (!own) return be;
    const sx = pumpkinSize.w / basePumpkinSize.w, sy = pumpkinSize.h / basePumpkinSize.h;
    const scale = (r) => ({ x: r.x * sx, y: r.y * sy, w: r.w * sx, h: r.h * sy });
    return { left: scale(be.left), right: scale(be.right), home: be.home };
  }

  /** URL of a theme file: each part encoded (names may contain spaces, #, ...). */
  const fileUrl = (folder, file) => THEME_DIR + encodeURIComponent(folder) + '/' + encodeURIComponent(file);

  // ---------------------------------------------------------------------------
  // Loading (browser only)

  /** The themes listed by make-themes, or just base when there is no list. */
  async function listThemes() {
    let data = globalThis.HALLOWEEN_THEMES;
    if (!data) {
      try {
        const r = await fetch(THEME_DIR + 'themes.json', { cache: 'no-cache' });
        if (r.ok) data = await r.json();
      } catch (e) { /* opened from disk without themes.js, or no list yet */ }
    }
    const list = (data && Array.isArray(data.themes) ? data.themes : [])
      .filter((t) => t && typeof t.folder === 'string')
      .map((t) => ({
        folder: t.folder, files: Array.isArray(t.files) ? t.files : null, settings: t.settings || null,
        gifs: t.gifs && typeof t.gifs === 'object' ? t.gifs : null,
      }));
    if (!list.some((t) => t.folder === 'base')) list.unshift({ folder: 'base', files: null, settings: null });
    return list;
  }

  /** Run a theme's theme.js, which calls HALLOWEEN_THEME({...}); resolves with its settings (or null). */
  function loadThemeScript(folder) {
    return new Promise((resolve) => {
      const el = document.createElement('script');
      let got = null;
      globalThis.HALLOWEEN_THEME = (s) => { got = s; };
      el.src = fileUrl(folder, 'theme.js');
      el.onload = () => { el.remove(); resolve(got); };
      el.onerror = () => { el.remove(); resolve(null); };
      document.head.appendChild(el);
    });
  }

  /**
   * A theme's files and settings. theme.js is always tried (even if the list
   * made by make-themes doesn't have it yet), so settings saved from the
   * Configure Theme dialog work straight away; it wins over the theme.json
   * copied into the list.
   */
  async function readTheme(entry) {
    const t = { ...entry };
    {
      const s = await loadThemeScript(t.folder);
      if (s) {
        const { files, ...settings } = s;
        t.settings = settings;
        if (!t.files && Array.isArray(files)) t.files = files;
      }
    }
    if (!t.settings && (!t.files || t.files.includes('theme.json'))) {
      try {
        const r = await fetch(fileUrl(t.folder, 'theme.json'), { cache: 'no-cache' });
        if (r.ok) t.settings = await r.json();
      } catch (e) { /* opened from disk: theme.js or the list made by make-themes is needed */ }
    }
    t.files = t.files || [];
    return t;
  }

  const loadImage = (url) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { console.warn('Cannot load', url); resolve(null); };
    img.src = url;
  });

  /** A GIF's bytes as make-themes embedded them in its list (for pages opened from disk), or null. */
  function embeddedGif(folder, file) {
    const t = themes.list.find((x) => x.folder === folder);
    const b64 = t && t.gifs && t.gifs[file];
    if (typeof b64 !== 'string') return null;
    try {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    } catch (e) { return null; }
  }

  /** A GIF's bytes: fetched (pages from a web server) or embedded by make-themes (pages opened from disk). */
  async function gifBytes(entry) {
    if (typeof location === 'undefined' || location.protocol !== 'file:') {
      try {
        const r = await fetch(fileUrl(entry.owner, entry.file));
        if (r.ok) return new Uint8Array(await r.arrayBuffer());
      } catch (e) { /* try the embedded copy */ }
    }
    return embeddedGif(entry.owner, entry.file);
  }

  /** A canvas standing in for an <img> (the stage reads naturalWidth / naturalHeight). */
  function frameCanvas(w, h, rgba) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.naturalWidth = w; c.naturalHeight = h;
    c.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
    return c;
  }

  /**
   * An animated GIF's frames, ready to play ({frames, delays, total, index}),
   * or null for a still GIF or one whose bytes can't be had (browsers draw
   * only an animated picture's first frame on a canvas, so the page decodes
   * it itself).
   */
  async function gifAnimation(entry) {
    const bytes = await gifBytes(entry);
    if (!bytes || !H.gif) return null;
    try {
      const d = H.gif.decode(bytes);
      if (d.frames.length < 2) return null;
      const delays = d.frames.map((f) => f.delay);
      return {
        frames: d.frames.map((f) => frameCanvas(d.width, d.height, f.rgba)),
        delays, total: delays.reduce((a, v) => a + v, 0), index: 0,
      };
    } catch (e) {
      console.warn('Cannot read the GIF', entry.file, e);
      return null;
    }
  }

  /** Load a sheet or picture: {img, frames, fw, fh, ...} (plus anim for an animated GIF). */
  async function loadSheet(entry) {
    if (!entry) return null;
    const frames = Math.max(1, entry.frames || 1);
    if (/\.gif$/i.test(entry.file)) {
      const anim = await gifAnimation(entry);
      if (anim) {
        const img = anim.frames[0];
        return { ...entry, img, frames, fw: img.width / frames, fh: img.height, anim };
      }
    }
    const img = await loadImage(fileUrl(entry.owner, entry.file));
    if (!img) return null;
    return { ...entry, img, frames, fw: img.naturalWidth / frames, fh: img.naturalHeight };
  }

  /**
   * Show each animated picture's frame for the time `now` (ms), on the GIF's
   * own timing. A cut-out pumpkin shows its cut frame (anim.view).
   */
  function animate(loaded, now) {
    if (!loaded) return;
    for (const pic of [...Object.values(loaded.images || {}), ...(loaded.candyImages || [])]) {
      const a = pic && pic.anim;
      if (!a || !a.total) continue;
      let t = ((now % a.total) + a.total) % a.total, i = 0;
      while (i < a.delays.length - 1 && t >= a.delays[i]) { t -= a.delays[i]; i++; }
      a.index = i;
      pic.img = a.view ? a.view(i) : a.frames[i];
    }
  }

  /**
   * Apply the theme's cut-out (settings.cutout, see cutout.js) to its own
   * pumpkin and pumpkin-back. Without a pumpkin-back of its own, a cut-out
   * pumpkin gets a black one the shape of its outline. The original pictures
   * are kept, so the cut-out can change (Configure Theme) or go.
   */
  function cutImages(loaded) {
    const p = loaded.images.pumpkin;
    if (!p || !H.cutout || typeof document === 'undefined') return;
    const ownPumpkin = p.owner === loaded.folder;
    const cut = ownPumpkin && H.cutout.clean(loaded.settings.cutout);
    const key = JSON.stringify(cut || null);
    if (p.cutKey === key) return;
    p.cutKey = key;
    p.original = p.original || (p.anim ? p.anim.frames[0] : p.img);
    p.img = cut ? H.cutout.cutPicture(p.original, cut) : p.original;
    if (p.anim) {
      const frames = [p.img];  // each frame cut once, when first shown
      p.anim.view = cut ? (i) => (frames[i] ||= H.cutout.cutPicture(p.anim.frames[i], cut)) : null;
    }
    const back = loaded.images['pumpkin-back'];
    if (back && !back.made) {
      if (back.owner === loaded.folder) {
        back.original = back.original || (back.anim ? back.anim.frames[0] : back.img);
        back.img = cut ? H.cutout.cutPicture(back.original, cut, true) : back.original;
        if (back.anim) {
          const frames = [back.img];
          back.anim.view = cut ? (i) => (frames[i] ||= H.cutout.cutPicture(back.anim.frames[i], cut, true)) : null;
        }
      }
    } else if (cut) {
      loaded.images['pumpkin-back'] = { img: H.cutout.blackBack(p.original, cut), frames: 1, fw: p.fw, fh: p.fh, owner: p.owner, pixelated: p.pixelated, made: true };
    } else if (back && back.made) loaded.images['pumpkin-back'] = null;
  }

  const themes = {
    list: [],
    base: null,

    /** Find the themes and read base. */
    async init() {
      this.list = await listThemes();
      this.base = await readTheme(this.list.find((t) => t.folder === 'base'));
      return this.list;
    },

    /** Load a theme (pictures and sound URLs), with base filling the gaps. */
    async load(folder) {
      const entry = this.list.find((t) => t.folder === folder) || this.base;
      const theme = entry.folder === 'base' ? this.base : await readTheme(entry);
      const c = combine(theme, this.base);
      const loaded = { ...c, images: {}, candyImages: [] };
      const keys = Object.keys(c.assets);
      const sheets = await Promise.all(keys.map((k) => loadSheet(c.assets[k])));
      keys.forEach((k, i) => { loaded.images[k] = sheets[i]; });
      loaded.candyImages = (await Promise.all(c.candy.map(loadSheet))).filter(Boolean);
      // base's pictures are needed to scale base's eye areas and sprites into other themes
      const baseC = combine(this.base, this.base);
      loaded.basePumpkin = (folder === 'base' || !c.assets.pumpkin || c.assets.pumpkin.owner === 'base')
        ? loaded.images.pumpkin : await loadSheet(baseC.assets.pumpkin);
      loaded.baseBackground = (!c.assets.background || c.assets.background.owner === 'base')
        ? loaded.images.background : await loadSheet(baseC.assets.background);
      loaded.baseEye = (!c.assets.eye || c.assets.eye.owner === 'base')
        ? loaded.images.eye : await loadSheet(baseC.assets.eye);
      const p = loaded.images.pumpkin, bp = loaded.basePumpkin;
      loaded.eyes = eyeAreas(c, p ? { w: p.img.naturalWidth, h: p.img.naturalHeight } : { w: 1, h: 1 },
        bp ? { w: bp.img.naturalWidth, h: bp.img.naturalHeight } : { w: 1, h: 1 });
      loaded.soundUrls = {};
      for (const k of SOUNDS) loaded.soundUrls[k] = c.sounds[k].map((s) => fileUrl(s.owner, s.file));
      loaded.entry = theme;
      cutImages(loaded);
      return loaded;
    },

    /**
     * Use new settings for a loaded theme (from the Configure Theme dialog):
     * frame rate, animation, facing, tint, square pixels and eye areas change
     * at once; the pictures stay loaded.
     */
    apply(loaded, settings) {
      const entry = { ...loaded.entry, settings };
      const c = combine(entry, loaded.folder === 'base' ? entry : this.base);
      loaded.entry = entry;
      loaded.settings = c.settings;
      loaded.name = c.name;
      loaded.frameRate = c.frameRate;
      loaded.sprites = c.sprites;
      if (loaded.folder === 'base') loaded.baseSettings = c.settings;
      for (const k of Object.keys(loaded.images)) if (loaded.images[k] && c.assets[k]) loaded.images[k].pixelated = c.assets[k].pixelated;
      const madeBack = loaded.images['pumpkin-back'];
      if (madeBack && madeBack.made && loaded.images.pumpkin) madeBack.pixelated = loaded.images.pumpkin.pixelated;
      cutImages(loaded);
      loaded.candyImages.forEach((img, i) => { if (c.candy[i]) img.pixelated = c.candy[i].pixelated; });
      const p = loaded.images.pumpkin, bp = loaded.basePumpkin;
      loaded.eyes = eyeAreas(c, p ? { w: p.img.naturalWidth, h: p.img.naturalHeight } : { w: 1, h: 1 },
        bp ? { w: bp.img.naturalWidth, h: bp.img.naturalHeight } : { w: 1, h: 1 });
      if (loaded.folder === 'base') this.base = entry;
      const listed = this.list.find((t) => t.folder === loaded.folder);
      if (listed) listed.settings = settings;
      return loaded;
    },
  };

  themes.parseFiles = parseFiles;
  themes.combine = combine;
  themes.eyeAreas = eyeAreas;
  themes.fileUrl = fileUrl;
  themes.animate = animate;
  themes.embeddedGif = embeddedGif;
  themes.DEFAULTS = DEFAULTS;
  H.themes = themes;
})(globalThis.H128 = globalThis.H128 || {});
