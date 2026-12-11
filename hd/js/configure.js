/*
 * configure.js - HD: the Configure Theme dialog.
 *
 *   Eyes             drag a box over each eye hole (where the eye's centre may
 *                    move) and the cross where the eyes rest
 *   Animation        frames per second, square pixels, and for each sprite:
 *                    on ones/twos/threes/fours, which way it was drawn facing,
 *                    and (candy) whether to tint it
 *   Sounds and Candy what the theme's files give (counts come from the files)
 *   Save             theme.json / theme.js: saved into the theme's folder
 *                    (Chrome and Edge), downloaded, or copied
 *
 * Changes apply to the running pumpkin at once (themes.apply).
 */
(function (H) {
  'use strict';

  const SPRITES = ['witch', 'ghost', 'cat', 'mummy', 'monster', 'candy', 'spider'];  // the Animation tab's rows
  const SIZED = [...SPRITES, 'pumpkin', 'eye'];      // everything with settings in "sprites" (these two: size only, on the Eyes tab)
  const LABELS = {
    witch: 'Witch', ghost: 'Ghost', cat: 'Black cat', mummy: 'Mummy', monster: "Frankenstein's monster", candy: 'Candy',
    spider: 'Spider',
  };
  const SIZE_MIN = 5, SIZE_MAX = 1000;  // percent
  const STEPS = ['on ones', 'on twos', 'on threes', 'on fours'];
  const SOUND_LABELS = { 'spider-move': 'Spider climbing', ghost: 'Ghost', thunder: 'Thunder' };
  const MIN_EYE = 4;                  // smallest eye box, in pumpkin pixels

  // ---------------------------------------------------------------------------
  // Pure helpers (used by the tests too)
  // ---------------------------------------------------------------------------

  /**
   * Move or resize a box. handle: 'move', or the edges/corners it drags
   * ('n', 'se', ...). dx, dy in the box's units; bounds {w, h} keeps it inside.
   */
  function dragRect(r, handle, dx, dy, bounds) {
    return H.cutout.dragBox(r, handle, dx, dy, bounds, MIN_EYE);
  }

  /**
   * What is under the point (px, py) (pumpkin pixels): {side, handle} for an
   * eye box's corner, edge or inside, {home: side} for a resting cross, or null.
   * tol: how near counts, in pumpkin pixels.
   */
  function hitTest(eyes, px, py, tol) {
    for (const side of ['left', 'right']) {
      const r = eyes[side], home = eyes.home || { x: 0.5, y: 0.5 };
      const hx = r.x + home.x * r.w, hy = r.y + home.y * r.h;
      if (Math.abs(px - hx) <= tol && Math.abs(py - hy) <= tol) return { home: side };
    }
    for (const side of ['left', 'right']) {
      const r = eyes[side];
      const inX = px >= r.x - tol && px <= r.x + r.w + tol;
      const inY = py >= r.y - tol && py <= r.y + r.h + tol;
      if (!inX || !inY) continue;
      let v = '', hz = '';
      if (Math.abs(py - r.y) <= tol) v = 'n'; else if (Math.abs(py - (r.y + r.h)) <= tol) v = 's';
      if (Math.abs(px - r.x) <= tol) hz = 'w'; else if (Math.abs(px - (r.x + r.w)) <= tol) hz = 'e';
      if (v || hz) return { side, handle: v + hz };
      return { side, handle: 'move' };
    }
    return null;
  }

  const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
  const roundRect = (r) => ({ x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h) });

  /** Tidy settings for saving: the dialog's choices, plus anything else the theme already had. */
  function cleanSettings(s) {
    const out = { ...s };
    if (s.eyes) {
      out.eyes = {
        left: roundRect(s.eyes.left),
        right: roundRect(s.eyes.right),
        home: { x: round(s.eyes.home.x, 4), y: round(s.eyes.home.y, 4) },
      };
    }
    out.frameRate = Math.max(1, Math.min(60, Math.round(Number(s.frameRate) || 30)));
    out.pixelated = !!s.pixelated;
    out.sprites = {};
    for (const k of SIZED) {
      const p = (s.sprites || {})[k];
      if (!p) continue;
      const q = {};
      const sizeOnly = k === 'spider' || k === 'pumpkin' || k === 'eye';
      if (!sizeOnly) q.step = Math.max(1, Math.min(4, p.step | 0 || 1));      // the spider's frames follow its climbing
      if (k !== 'candy' && !sizeOnly) q.facing = p.facing === 'right' ? 'right' : 'left';
      if (k === 'ghost' || k === 'candy') q.tint = !!p.tint;
      const size = Math.round(Number(p.size));
      if (Number.isFinite(size) && size > 0 && size !== 100) q.size = Math.max(SIZE_MIN, Math.min(SIZE_MAX, size));
      if (Object.keys(q).length) out.sprites[k] = q;
    }
    if ('cutout' in s) {
      const cut = H.cutout.clean(s.cutout);
      if (cut) out.cutout = cut; else delete out.cutout;
    }
    return out;
  }

  const themeJson = (settings) => JSON.stringify(settings, null, 2) + '\n';

  /** theme.js: the same settings as a script (base's also lists its files, for pages without themes.js). */
  function themeJs(settings, files) {
    const body = files ? { ...settings, files } : settings;
    return '// This theme\'s settings (the same as theme.json), for pages opened from disk.\n' +
      '// Made by the Configure Theme dialog of the HD version.\n' +
      `HALLOWEEN_THEME(${JSON.stringify(body, null, 2)});\n`;
  }

  // Other tabs (cutout-tool.js) add themselves here: {open(), show(), draw(t)}.
  const panels = {};
  const configure = { dragRect, hitTest, cleanSettings, themeJson, themeJs, panels };
  H.configure = configure;

  if (typeof document === 'undefined' || !document.getElementById('theme-dialog')) return;

  // ---------------------------------------------------------------------------
  // The dialog
  // ---------------------------------------------------------------------------
  const { stage, themes } = H;
  const $ = (id) => document.getElementById(id);
  const dialog = $('theme-dialog');
  const eyesCanvas = $('td-eyes-canvas');
  const eyesView = eyesCanvas.parentElement;
  const fpsInput = $('td-fps');
  const pixInput = $('td-pixelated');
  const moveBox = $('td-eyes-move');
  const jsonBox = $('td-json');
  const saveStatus = $('td-save-status');

  let edit = null;           // the settings being edited
  let theme = null;          // the loaded theme
  let raf = 0;
  const previews = [];       // sprite preview canvases: {canvas, sheets, key}

  function currentSettings() {
    const t = stage.theme;
    return {
      ...t.settings,
      frameRate: t.frameRate,
      pixelated: !!t.settings.pixelated,
      eyes: {
        left: { ...t.eyes.left }, right: { ...t.eyes.right },
        home: { ...(t.eyes.home || { x: 0.5, y: 10 / 13 }) },
      },
      sprites: Object.fromEntries(SIZED.map((k) => [k, { ...t.sprites[k] }])),
    };
  }

  /** Use the edited settings now, and show them as JSON. */
  function changed() {
    const s = cleanSettings(edit);
    themes.apply(theme, s);
    jsonBox.value = themeJson(s);
    fillEyeFields();
  }

  // ---- tabs ----
  for (const tab of dialog.querySelectorAll('[role=tab]')) {
    tab.addEventListener('click', () => showTab(tab.dataset.tab));
  }
  function showTab(name) {
    for (const t of dialog.querySelectorAll('[role=tab]')) t.setAttribute('aria-selected', String(t.dataset.tab === name));
    for (const p of dialog.querySelectorAll('.td-panel')) p.hidden = p.dataset.panel !== name;
    if (name === 'eyes') sizeEyesCanvas();
    if (panels[name] && panels[name].show) panels[name].show();
  }

  // ---- eyes ----
  const pumpkinSize = () => {
    const p = theme.images.pumpkin;
    return p ? { w: p.img.naturalWidth, h: p.img.naturalHeight } : { w: 1, h: 1 };
  };
  let view = { k: 1, dpr: 1 };      // canvas pixels per pumpkin pixel

  function sizeEyesCanvas() {
    const { w, h } = pumpkinSize();
    const box = eyesView.getBoundingClientRect();
    const maxW = Math.max(200, box.width), maxH = Math.max(160, Math.min(window.innerHeight * 0.45, 460));
    const k = Math.min(maxW / w, maxH / h);
    const dpr = window.devicePixelRatio || 1;
    eyesCanvas.style.width = `${Math.round(w * k)}px`;
    eyesCanvas.style.height = `${Math.round(h * k)}px`;
    eyesCanvas.width = Math.round(w * k * dpr);
    eyesCanvas.height = Math.round(h * k * dpr);
    view = { k: k * dpr, dpr };
  }

  /** Where an eye's centre is drawn (pumpkin pixels): at rest, or going round its box. */
  function eyeAt(side, t) {
    const r = edit.eyes[side], home = edit.eyes.home;
    if (!moveBox.checked) return { x: r.x + home.x * r.w, y: r.y + home.y * r.h };
    const a = (t / 2000) * 2 * Math.PI;
    return { x: r.x + (0.5 + 0.5 * Math.cos(a)) * r.w, y: r.y + (0.5 + 0.5 * Math.sin(a)) * r.h };
  }

  function drawEyes(t) {
    const g = eyesCanvas.getContext('2d');
    const k = view.k;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, eyesCanvas.width, eyesCanvas.height);
    const p = theme.images.pumpkin, back = theme.images['pumpkin-back'], eye = theme.images.eye;
    g.imageSmoothingEnabled = !(p && p.pixelated);
    g.fillStyle = '#222';
    g.fillRect(0, 0, eyesCanvas.width, eyesCanvas.height);
    if (back) g.drawImage(back.img, 0, 0, eyesCanvas.width, eyesCanvas.height);
    else if (p) { g.fillStyle = '#000'; g.fillRect(0, 0, eyesCanvas.width, eyesCanvas.height); }
    if (eye) {
      // the eye's size against the pumpkin, as on the stage
      const pr = stage.pumpkinRect(), es = stage.eyeSize();
      const ew = (es.w / pr.scale) * k, eh = (es.h / pr.scale) * k;
      g.imageSmoothingEnabled = !eye.pixelated;
      for (const side of ['left', 'right']) {
        const c = eyeAt(side, t);
        g.drawImage(eye.img, 0, 0, eye.fw, eye.fh, c.x * k - ew / 2, c.y * k - eh / 2, ew, eh);
      }
    }
    if (p) { g.imageSmoothingEnabled = !p.pixelated; g.drawImage(p.img, 0, 0, eyesCanvas.width, eyesCanvas.height); }

    // the boxes, their handles and the resting crosses
    const hs = 5 * view.dpr;
    for (const side of ['left', 'right']) {
      const r = edit.eyes[side];
      const x = r.x * k, y = r.y * k, w = r.w * k, h = r.h * k;
      g.fillStyle = 'rgba(40, 120, 255, 0.35)';
      g.fillRect(x, y, w, h);
      g.strokeStyle = 'rgba(120, 180, 255, 0.95)';
      g.lineWidth = 1.5 * view.dpr;
      g.strokeRect(x, y, w, h);
      g.fillStyle = '#9cc4ff';
      for (const [hx, hy] of [[x, y], [x + w / 2, y], [x + w, y], [x, y + h / 2], [x + w, y + h / 2], [x, y + h], [x + w / 2, y + h], [x + w, y + h]]) {
        g.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
      }
      const cx = x + edit.eyes.home.x * w, cy = y + edit.eyes.home.y * h;
      g.strokeStyle = '#fff';
      g.beginPath();
      g.moveTo(cx - hs * 1.6, cy); g.lineTo(cx + hs * 1.6, cy);
      g.moveTo(cx, cy - hs * 1.6); g.lineTo(cx, cy + hs * 1.6);
      g.stroke();
      g.fillStyle = '#fff';
      g.font = `${12 * view.dpr}px system-ui, sans-serif`;
      g.fillText(side === 'left' ? 'L' : 'R', x + 3 * view.dpr, y - 4 * view.dpr);
    }
  }

  const CURSORS = { move: 'move', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };
  let drag = null;
  const toPumpkin = (e) => {
    const b = eyesCanvas.getBoundingClientRect();
    return { x: ((e.clientX - b.left) * view.dpr) / view.k, y: ((e.clientY - b.top) * view.dpr) / view.k };
  };
  const tolerance = () => (8 * view.dpr) / view.k;

  eyesCanvas.addEventListener('pointerdown', (e) => {
    const p = toPumpkin(e);
    const hit = hitTest(edit.eyes, p.x, p.y, tolerance());
    if (!hit) return;
    drag = { hit, from: p, start: { left: { ...edit.eyes.left }, right: { ...edit.eyes.right } } };
    eyesCanvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  eyesCanvas.addEventListener('pointermove', (e) => {
    const p = toPumpkin(e);
    if (!drag) {
      const hit = hitTest(edit.eyes, p.x, p.y, tolerance());
      eyesCanvas.style.cursor = !hit ? 'default' : hit.home ? 'crosshair' : CURSORS[hit.handle];
      return;
    }
    if (drag.hit.home) {
      const r = edit.eyes[drag.hit.home];
      edit.eyes.home = {
        x: Math.max(0, Math.min(1, (p.x - r.x) / r.w)),
        y: Math.max(0, Math.min(1, (p.y - r.y) / r.h)),
      };
    } else {
      const side = drag.hit.side;
      edit.eyes[side] = dragRect(drag.start[side], drag.hit.handle, p.x - drag.from.x, p.y - drag.from.y, pumpkinSize());
    }
    changed();
  });
  const endDrag = () => { drag = null; };
  eyesCanvas.addEventListener('pointerup', endDrag);
  eyesCanvas.addEventListener('pointercancel', endDrag);

  function fillEyeFields() {
    for (const input of dialog.querySelectorAll('[data-eye]')) {
      if (document.activeElement !== input) input.value = round(edit.eyes[input.dataset.eye][input.dataset.k], 0);
    }
    for (const input of dialog.querySelectorAll('[data-home]')) {
      if (document.activeElement !== input) input.value = round(edit.eyes.home[input.dataset.home] * 100, 0);
    }
    for (const input of dialog.querySelectorAll('[data-size]')) {
      if (document.activeElement !== input) input.value = String((edit.sprites[input.dataset.size] || {}).size || 100);
    }
  }
  // the pumpkin's and eyes' size settings (percent, like the sprites')
  for (const input of dialog.querySelectorAll('[data-size]')) {
    input.min = String(SIZE_MIN); input.max = String(SIZE_MAX);
    input.addEventListener('input', () => {
      const v = Number(input.value), k = input.dataset.size;
      if (!Number.isFinite(v) || v < SIZE_MIN) return;
      edit.sprites[k] = { ...edit.sprites[k], size: Math.min(SIZE_MAX, v) };
      changed();
    });
  }
  for (const input of dialog.querySelectorAll('[data-eye]')) {
    input.addEventListener('input', () => {
      const v = Number(input.value);
      if (!Number.isFinite(v)) return;
      const r = { ...edit.eyes[input.dataset.eye], [input.dataset.k]: v };
      r.w = Math.max(MIN_EYE, r.w); r.h = Math.max(MIN_EYE, r.h);
      edit.eyes[input.dataset.eye] = r;
      changed();
    });
  }
  for (const input of dialog.querySelectorAll('[data-home]')) {
    input.addEventListener('input', () => {
      const v = Number(input.value);
      if (!Number.isFinite(v)) return;
      edit.eyes.home = { ...edit.eyes.home, [input.dataset.home]: Math.max(0, Math.min(1, v / 100)) };
      changed();
    });
  }
  $('td-eyes-reset').addEventListener('click', () => {
    // what the theme would use with no eye settings of its own
    const { eyes: _ignored, ...rest } = theme.settings;
    const c = themes.combine({ ...theme.entry, settings: rest }, theme.folder === 'base' ? theme.entry : themes.base);
    const bp = theme.basePumpkin;
    const e = themes.eyeAreas(c, pumpkinSize(), bp ? { w: bp.img.naturalWidth, h: bp.img.naturalHeight } : pumpkinSize());
    edit.eyes = { left: { ...e.left }, right: { ...e.right }, home: { ...(e.home || { x: 0.5, y: 10 / 13 }) } };
    changed();
  });

  // ---- animation ----
  fpsInput.addEventListener('input', () => {
    const v = Number(fpsInput.value);
    if (Number.isFinite(v) && v >= 1) { edit.frameRate = Math.min(60, v); changed(); }
  });
  pixInput.addEventListener('change', () => { edit.pixelated = pixInput.checked; changed(); });

  function buildSprites() {
    const box = $('td-sprites');
    box.replaceChildren();
    previews.length = 0;
    for (const k of SPRITES) {
      const sheets = k === 'candy' ? theme.candyImages : [theme.images[k]].filter(Boolean);
      const row = document.createElement('div');
      row.className = 'td-sprite';
      const canvas = document.createElement('canvas');
      canvas.className = 'td-preview';
      canvas.width = (k === 'candy' ? Math.min(4, Math.max(1, sheets.length)) : 1) * 120;
      canvas.height = 80;
      canvas.style.width = `${canvas.width / 2}px`;
      canvas.style.height = `${canvas.height / 2}px`;
      previews.push({ canvas, sheets, key: k });
      const info = document.createElement('div');
      info.className = 'td-sprite-info';
      const frames = sheets.length ? sheets.map((s) => s.frames).join(', ') : '0';
      const owner = sheets.length && sheets[0].owner !== theme.folder ? ' (from base)' : '';
      const title = document.createElement('b');
      title.textContent = LABELS[k];
      const sub = document.createElement('span');
      sub.className = 'td-help';
      const gifs = sheets.filter((s) => s.anim);
      sub.textContent = k === 'candy'
        ? `${sheets.length} picture${sheets.length === 1 ? '' : 's'} (${new Set(sheets.map((x) => x.frames)).size === 1
          ? `${sheets[0].frames} frame${sheets[0].frames === 1 ? '' : 's'} each` : `frames: ${frames}`})${owner}`
        : `${frames} frame${frames === '1' ? '' : 's'}${owner}`;
      if (gifs.length) {
        const n = gifs.map((s) => s.anim.frames.length).join(', ');
        sub.textContent = k === 'candy'
          ? `${sheets.length} picture${sheets.length === 1 ? '' : 's'}, ${gifs.length} of them animated GIFs (playing their own animation)${owner}`
          : `animated GIF: ${n} frames, playing its own animation${owner}`;
      }
      // a sheet's own frames (from the name) still step; a one-frame animated GIF only plays itself
      const onlyGifs = sheets.length > 0 && sheets.every((s) => s.anim && s.frames === 1);
      info.append(title, sub);

      const controls = document.createElement('div');
      controls.className = 'td-sprite-controls';
      // size: a percentage of the picture's size, with how big that is on this screen
      const sizeLab = document.createElement('label');
      sizeLab.title = 'How big the sprite is drawn: 100% is the size of its picture against the background';
      const size = document.createElement('input');
      size.type = 'number';
      size.min = String(SIZE_MIN); size.max = String(SIZE_MAX); size.step = '5';
      size.value = String(edit.sprites[k].size || 100);
      size.setAttribute('aria-label', `${LABELS[k]} size, percent`);
      const onScreen = document.createElement('span');
      onScreen.className = 'td-help';
      const showSize = () => {
        const sheet = sheets[0];
        if (!sheet) { onScreen.textContent = ''; return; }
        const h = sheet.fh * stage.scaleFor(sheet.owner) * stage.sizeOf(k);
        onScreen.textContent = `(${Math.round((h / Math.max(1, stage.H)) * 100)}% of the screen's height)`;
      };
      size.addEventListener('input', () => {
        const v = Number(size.value);
        if (!Number.isFinite(v) || v < SIZE_MIN) return;
        edit.sprites[k] = { ...edit.sprites[k], size: Math.min(SIZE_MAX, v) };
        changed();
        showSize();
      });
      sizeLab.append(document.createTextNode('size '), size, document.createTextNode(' % '), onScreen);
      controls.append(sizeLab);
      showSize();
      if (k !== 'spider') {
        const step = document.createElement('select');
        STEPS.forEach((label, i) => step.append(new Option(label, String(i + 1))));
        step.value = String(edit.sprites[k].step || 1);
        step.addEventListener('change', () => { edit.sprites[k] = { ...edit.sprites[k], step: Number(step.value) }; changed(); });
        step.setAttribute('aria-label', `${LABELS[k]} animation`);
        if (onlyGifs) { step.disabled = true; step.title = 'Animated GIFs play at their own speed'; }
        controls.append(step);
      }
      if (k !== 'candy' && k !== 'spider') {
        const facing = document.createElement('select');
        facing.append(new Option('drawn facing left', 'left'), new Option('drawn facing right', 'right'));
        facing.value = edit.sprites[k].facing === 'right' ? 'right' : 'left';
        facing.addEventListener('change', () => { edit.sprites[k] = { ...edit.sprites[k], facing: facing.value }; changed(); });
        facing.setAttribute('aria-label', `${LABELS[k]} picture faces`);
        controls.append(facing);
      }
      if (k === 'ghost' || k === 'candy') {
        const lab = document.createElement('label');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!edit.sprites[k].tint;
        cb.addEventListener('change', () => { edit.sprites[k] = { ...edit.sprites[k], tint: cb.checked }; changed(); });
        lab.append(cb, document.createTextNode(k === 'ghost' ? ' tint a random colour' : ' tint in five colours'));
        controls.append(lab);
      }
      row.append(canvas, info, controls);
      box.append(row);
    }
  }

  function drawPreviews(t) {
    const fps = cleanSettings(edit).frameRate;
    for (const { canvas, sheets, key } of previews) {
      const g = canvas.getContext('2d');
      g.clearRect(0, 0, canvas.width, canvas.height);
      const step = Math.max(1, edit.sprites[key].step || 1);
      const tick = Math.floor((t / 1000) * fps / step);
      sheets.forEach((s, i) => {
        const cell = canvas.width / Math.max(1, Math.min(4, sheets.length));
        if (i >= 4) return;
        const k = Math.min((cell - 8) / s.fw, (canvas.height - 8) / s.fh);
        const w = s.fw * k, h = s.fh * k;
        g.imageSmoothingEnabled = !s.pixelated;
        const f = tick % s.frames;
        const tint = edit.sprites[key].tint && H.render.tinted ? [[255, 119, 119], [238, 238, 119], [0, 204, 85], [0, 136, 255], [204, 68, 204]][i % 5] : null;
        const src = tint ? H.render.tinted(s.img, tint) : s.img;
        g.drawImage(src, f * s.fw, 0, s.fw, s.fh, i * cell + (cell - w) / 2, (canvas.height - h) / 2, w, h);
      });
    }
  }

  // ---- sounds and candy ----
  function buildSounds() {
    const box = $('td-sounds');
    box.replaceChildren();
    const list = document.createElement('div');
    list.className = 'td-sound-list';
    for (const kind of ['spider-move', 'ghost', 'thunder']) {
      const files = (theme.sounds || {})[kind] || [];
      const urls = theme.soundUrls[kind] || [];
      const row = document.createElement('div');
      row.className = 'td-sound';
      const title = document.createElement('b');
      title.textContent = `${SOUND_LABELS[kind]}: ${files.length} sound${files.length === 1 ? '' : 's'}`;
      if (files.length && files[0].owner !== theme.folder) title.textContent += ' (from base)';
      row.append(title);
      files.forEach((f, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = `▶ ${f.file}`;
        b.title = 'Play';
        b.addEventListener('click', () => {
          const a = new Audio(urls[i]);
          a.muted = H.sounds ? H.sounds.muted : false;
          a.play().catch(() => {});
        });
        row.append(b);
      });
      list.append(row);
    }
    const candy = document.createElement('p');
    const letters = theme.candyImages.map((c) => c.letter).filter(Boolean);
    candy.textContent = `Candy: ${theme.candyImages.length} picture${theme.candyImages.length === 1 ? '' : 's'}` +
      (letters.length ? ` (candy ${letters[0]}${letters.length > 1 ? ` to candy ${letters.at(-1)}` : ''})` : '') +
      (theme.candyImages.length && theme.candyImages[0].owner !== theme.folder ? ', from base' : '') + '.';
    box.append(list, candy);
  }

  // ---- save ----
  const filesForJs = () => (theme.folder === 'base' && theme.entry && theme.entry.files ? theme.entry.files : null);

  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: name.endsWith('.json') ? 'application/json' : 'text/javascript' }));
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $('td-download-json').addEventListener('click', () => download('theme.json', themeJson(cleanSettings(edit))));
  $('td-download-js').addEventListener('click', () => download('theme.js', themeJs(cleanSettings(edit), filesForJs())));
  $('td-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(jsonBox.value); saveStatus.textContent = 'Copied.'; }
    catch (e) { jsonBox.select(); saveStatus.textContent = 'Select the text below and copy it.'; }
  });

  const saveBtn = $('td-save-folder');
  if (!window.showDirectoryPicker) {
    saveBtn.disabled = true;
    saveBtn.title = 'This browser can\'t save into folders: use the downloads (or Chrome / Edge)';
  }
  saveBtn.addEventListener('click', async () => {
    try {
      const dir = await window.showDirectoryPicker({ id: 'halloween128-theme', mode: 'readwrite' });
      if (dir.name !== theme.folder &&
        !confirm(`That folder is "${dir.name}", not "${theme.folder}". Save this theme's settings there anyway?`)) return;
      const s = cleanSettings(edit);
      for (const [name, text] of [['theme.json', themeJson(s)], ['theme.js', themeJs(s, filesForJs())]]) {
        const fh = await dir.getFileHandle(name, { create: true });
        const w = await fh.createWritable();
        await w.write(text);
        await w.close();
      }
      saveStatus.textContent = `Saved theme.json and theme.js in "${dir.name}".`;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      console.error(e);
      saveStatus.textContent = `Couldn't save there (${e.message}). Use the downloads instead.`;
    }
  });

  // ---- open / close ----
  function loop(t) {
    if (!dialog.open) { raf = 0; return; }
    const panel = dialog.querySelector('.td-panel:not([hidden])');
    if (panel && panel.dataset.panel === 'eyes') drawEyes(t);
    if (panel && panel.dataset.panel === 'anim') drawPreviews(t);
    if (panel && panels[panel.dataset.panel] && panels[panel.dataset.panel].draw) panels[panel.dataset.panel].draw(t);
    raf = requestAnimationFrame(loop);
  }

  for (const b of dialog.querySelectorAll('[data-close]')) b.addEventListener('click', () => dialog.close());
  window.addEventListener('resize', () => { if (dialog.open) sizeEyesCanvas(); });

  // for cutout-tool.js: the settings being edited, the theme, and "use them now"
  configure.session = {
    get edit() { return edit; },
    get theme() { return theme; },
    changed,
    showTab,
  };

  configure.open = function () {
    theme = stage.theme;
    if (!theme) return;
    edit = currentSettings();
    $('td-name').textContent = theme.folder === 'base' ? 'Base (C128)' : theme.name;
    $('td-folder').textContent = `themes/${theme.folder}/`;
    fpsInput.value = edit.frameRate;
    pixInput.checked = !!edit.pixelated;
    saveStatus.textContent = '';
    jsonBox.value = themeJson(cleanSettings(edit));
    fillEyeFields();
    buildSprites();
    buildSounds();
    for (const p of Object.values(panels)) if (p.open) p.open();
    dialog.showModal();
    showTab('eyes');
    if (!raf) raf = requestAnimationFrame(loop);
  };
})(globalThis.H128 = globalThis.H128 || {});
