/*
 * cutout-tool.js - HD: the Cut Out tab of the Configure Theme dialog.
 *
 *   1. Paint the pumpkin over a darkened copy of the picture (brush, eraser,
 *      undo), then Refine edge fits the painting to the picture's edges.
 *   2. Place shapes (rectangle, ellipse, triangle, quadrilateral) to cut out
 *      the eyes, and any more holes. Each eye's box follows its shape.
 *
 * The result goes in the theme's settings as "cutout" (see cutout.js) and
 * shows on the stage at once.
 */
(function (H) {
  'use strict';
  if (typeof document === 'undefined' || !document.getElementById('co-canvas') || !H.configure.session) return;

  const C = H.cutout;
  const session = H.configure.session;
  const $ = (id) => document.getElementById(id);
  const panelEl = document.querySelector('[data-panel=cutout]');
  const canvas = $('co-canvas');
  const statusEl = $('co-status');
  const SHAPE_LABELS = { rect: 'Rectangle', ellipse: 'Ellipse', triangle: 'Triangle', quad: 'Quadrilateral' };
  const ROLE_LABELS = { left: 'Left eye', right: 'Right eye', other: 'Hole' };
  const CURSORS = { move: 'move', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };
  const MASK_MAX = 1024;          // the painting is kept at most this many pixels across
  const UNDO_MAX = 12;

  let picture = null;             // the pumpkin picture as it was loaded (no cut-out)
  let fileImage = null;           // the same picture chosen from disk (readable when the page isn't)
  let size = { w: 1, h: 1 };      // picture pixels
  let ms = 1;                     // mask pixels per picture pixel
  const mask = document.createElement('canvas');   // white where painted
  const shown = document.createElement('canvas');  // the picture where painted, for drawing
  let shownDirty = true;
  let outline = null;             // Path2D of the outline, picture pixels
  let pixels = null;              // the picture's pixels at mask size
  let undo = [];
  let view = { k: 1, dpr: 1 };    // canvas pixels per picture pixel
  let pointer = null;             // picture pixels
  let painting = null;
  let holeDrag = null;
  let selected = -1;

  const edit = () => session.edit;
  const step = () => panelEl.querySelector('[name=co-step]:checked').value;
  const brushErases = () => panelEl.querySelector('[name=co-brush]:checked').value === 'erase';
  const say = (text) => { statusEl.textContent = text; };
  const holes = () => ((edit().cutout && edit().cutout.holes) || []).slice();

  // ---------------------------------------------------------------------------
  // The cut-out in the settings

  function setCut(patch) {
    const cur = edit().cutout || { outline: '', holes: [] };
    const next = { ...cur, size: { ...size }, ...patch };
    if (!next.outline && !(next.holes || []).length) delete edit().cutout;
    else edit().cutout = next;
    outline = next.outline ? new Path2D(next.outline) : null;
    session.changed();
  }

  /** The painting as an outline, into the settings. */
  function commitMask() {
    const g = mask.getContext('2d', { willReadFrequently: true });
    const data = g.getImageData(0, 0, mask.width, mask.height).data;
    const m = new Uint8Array(mask.width * mask.height);
    let any = 0;
    for (let i = 0; i < m.length; i++) { m[i] = data[i * 4 + 3] > 127 ? 1 : 0; any |= m[i]; }
    const d = any ? C.outlinePath(C.traceOutline(m, mask.width, mask.height, 0.7), 1 / ms) : '';
    setCut({ outline: d });
    shownDirty = true;
  }

  function maskFrom(m) {
    const g = mask.getContext('2d', { willReadFrequently: true });
    const img = g.createImageData(mask.width, mask.height);
    for (let i = 0; i < m.length; i++) if (m[i]) { const j = i * 4; img.data[j] = img.data[j + 1] = img.data[j + 2] = img.data[j + 3] = 255; }
    g.putImageData(img, 0, 0);
  }

  function pushUndo() {
    const g = mask.getContext('2d', { willReadFrequently: true });
    undo.push(g.getImageData(0, 0, mask.width, mask.height));
    if (undo.length > UNDO_MAX) undo.shift();
    $('co-undo').disabled = false;
  }
  function doUndo() {
    if (!undo.length) return;
    mask.getContext('2d').putImageData(undo.pop(), 0, 0);
    $('co-undo').disabled = !undo.length;
    commitMask();
  }

  // ---------------------------------------------------------------------------
  // Painting

  const toPicture = (e) => {
    const b = canvas.getBoundingClientRect();
    return { x: ((e.clientX - b.left) * view.dpr) / view.k, y: ((e.clientY - b.top) * view.dpr) / view.k };
  };
  const brushRadius = () => (Number($('co-size').value) / 2) * view.dpr / view.k;   // picture pixels

  function stroke(from, to) {
    const g = mask.getContext('2d');
    g.save();
    g.setTransform(ms, 0, 0, ms, 0, 0);
    g.globalCompositeOperation = brushErases() ? 'destination-out' : 'source-over';
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = brushRadius() * 2;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(from.x, from.y);
    g.lineTo(to.x + 0.01, to.y);
    g.stroke();
    g.restore();
    shownDirty = true;
  }

  // ---------------------------------------------------------------------------
  // Refining the edge (reads the picture's pixels)

  function readPixels() {
    if (pixels) return pixels;
    const src = fileImage || picture;
    const c = document.createElement('canvas');
    c.width = mask.width; c.height = mask.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0, c.width, c.height);
    try {
      pixels = g.getImageData(0, 0, c.width, c.height).data;
    } catch (e) {
      $('co-pick-row').hidden = false;
      say('Choose the picture file to refine the edge (see above).');
      return null;
    }
    return pixels;
  }

  function refine() {
    const rgba = readPixels();
    if (!rgba) return;
    say('Refining…');
    setTimeout(() => {
      const g = mask.getContext('2d', { willReadFrequently: true });
      const data = g.getImageData(0, 0, mask.width, mask.height).data;
      const m = new Uint8Array(mask.width * mask.height);
      for (let i = 0; i < m.length; i++) m[i] = data[i * 4 + 3] > 127 ? 1 : 0;
      if (!m.some(Boolean)) { say('Paint over the pumpkin first.'); return; }
      pushUndo();
      const out = C.refine(rgba, m, mask.width, mask.height, {
        band: (Number($('co-band').value) / 100) * Math.max(mask.width, mask.height),
        bias: Number($('co-bias').value) / 10,
        smooth: Number($('co-smooth').value),
      });
      maskFrom(out);
      commitMask();
      say('Edge refined. Touch up with the brush and refine again if needed (Undo goes back).');
    }, 20);
  }

  $('co-file').addEventListener('change', () => {
    const f = $('co-file').files[0];
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      if (Math.abs(img.naturalWidth / img.naturalHeight - size.w / size.h) > 0.01) {
        say(`That picture is ${img.naturalWidth} x ${img.naturalHeight}, not the shape of the pumpkin (${size.w} x ${size.h}).`);
        return;
      }
      fileImage = img;
      pixels = null;
      $('co-pick-row').hidden = true;
      refine();
    };
    img.onerror = () => say('That file isn\'t a picture this browser can open.');
    img.src = URL.createObjectURL(f);
  });

  // ---------------------------------------------------------------------------
  // Holes

  function updateHoles(list) {
    if (document.getElementById('co-follow').checked) {
      for (const h of list) {
        if (h.role !== 'left' && h.role !== 'right') continue;
        const b = C.shapeBounds(h);
        edit().eyes[h.role] = {
          x: Math.round(b.x), y: Math.round(b.y), w: Math.max(4, Math.round(b.w)), h: Math.max(4, Math.round(b.h)),
        };
      }
    }
    setCut({ holes: list });
  }

  function buildHoles() {
    const box = $('co-holes');
    box.replaceChildren();
    const list = holes();
    const rows = [];
    for (const role of ['left', 'right']) rows.push({ role, i: list.findIndex((h) => h.role === role) });
    list.forEach((h, i) => { if (h.role === 'other') rows.push({ role: 'other', i }); });
    let n = 0;
    for (const { role, i } of rows) {
      const row = document.createElement('div');
      row.className = 'co-hole' + (i >= 0 && i === selected ? ' selected' : '');
      const label = document.createElement('b');
      label.textContent = role === 'other' ? `${ROLE_LABELS.other} ${++n}` : ROLE_LABELS[role];
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', `${label.textContent} shape`);
      if (role !== 'other') sel.append(new Option('No cut-out', ''));
      for (const s of C.SHAPES) sel.append(new Option(SHAPE_LABELS[s], s));
      sel.value = i >= 0 ? list[i].shape : '';
      sel.addEventListener('change', () => {
        const cur = holes();
        if (!sel.value) cur.splice(i, 1);
        else {
          const b = i >= 0 ? C.shapeBounds(cur[i]) : edit().eyes[role];
          const h = C.shapeIn(sel.value, b, role);
          if (i >= 0) cur[i] = h; else cur.push(h);
          selected = i >= 0 ? i : cur.length - 1;
        }
        updateHoles(cur);
        buildHoles();
      });
      row.append(label, sel);
      if (role === 'other') {
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.textContent = 'Remove';
        rm.addEventListener('click', () => {
          const cur = holes();
          cur.splice(i, 1);
          selected = -1;
          updateHoles(cur);
          buildHoles();
        });
        row.append(rm);
      }
      box.append(row);
    }
  }

  $('co-add').addEventListener('click', () => {
    const cur = holes();
    const w = size.w * 0.16, h = size.h * 0.1;
    cur.push(C.shapeIn('triangle', { x: size.w / 2 - w / 2, y: size.h * 0.58, w, h }, 'other'));
    selected = cur.length - 1;
    updateHoles(cur);
    buildHoles();
  });

  /** Which hole is under p: the selected one first, then the top one. */
  function holeAt(p) {
    const list = holes(), tol = (8 * view.dpr) / view.k;
    const order = list.map((_, i) => i).reverse();
    if (selected >= 0 && selected < list.length) order.unshift(selected);
    for (const i of order) {
      const hit = C.hitShape(list[i], p.x, p.y, tol);
      if (hit !== null) return { i, hit };
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Pointer

  canvas.addEventListener('pointerdown', (e) => {
    if (!picture) return;
    const p = toPicture(e);
    if (step() === 'paint') {
      pushUndo();
      painting = p;
      stroke(p, p);
    } else {
      const found = holeAt(p);
      if (!found) { if (selected !== -1) { selected = -1; buildHoles(); } return; }
      if (selected !== found.i) { selected = found.i; buildHoles(); }
      holeDrag = { i: found.i, handle: found.hit, from: p, start: holes()[found.i] };
    }
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = toPicture(e);
    pointer = p;
    if (step() === 'paint') {
      canvas.style.cursor = 'none';
      if (painting) { stroke(painting, p); painting = p; }
      return;
    }
    if (holeDrag) {
      const cur = holes();
      cur[holeDrag.i] = C.dragShape(holeDrag.start, holeDrag.handle, p.x - holeDrag.from.x, p.y - holeDrag.from.y, size);
      updateHoles(cur);
      return;
    }
    const found = holeAt(p);
    canvas.style.cursor = !found ? 'default' : typeof found.hit === 'number' ? 'crosshair' : CURSORS[found.hit];
  });
  const endPointer = () => {
    if (painting) { painting = null; commitMask(); }
    holeDrag = null;
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', () => { pointer = null; });

  // ---------------------------------------------------------------------------
  // Buttons

  $('co-undo').addEventListener('click', doUndo);
  $('co-all').addEventListener('click', () => {
    pushUndo();
    const g = mask.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, mask.width, mask.height);
    commitMask();
  });
  $('co-clear').addEventListener('click', () => {
    pushUndo();
    mask.getContext('2d').clearRect(0, 0, mask.width, mask.height);
    commitMask();
  });
  $('co-refine').addEventListener('click', refine);
  $('co-remove').addEventListener('click', () => {
    if (!edit().cutout || !confirm('Remove the cut-out (the painted pumpkin and the holes)?')) return;
    pushUndo();
    mask.getContext('2d').clearRect(0, 0, mask.width, mask.height);
    delete edit().cutout;
    outline = null;
    selected = -1;
    session.changed();
    buildHoles();
    shownDirty = true;
  });
  $('co-png').addEventListener('click', () => {
    const cut = C.clean(edit().cutout);
    if (!cut) { say('There is no cut-out yet.'); return; }
    const c = C.cutPicture(fileImage || picture, cut);
    try {
      c.toBlob((blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'pumpkin.png';
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }, 'image/png');
    } catch (e) {
      $('co-pick-row').hidden = false;
      say('This browser won\'t save the picture when the page is opened from disk: choose the picture file above, then try again.');
    }
  });
  for (const r of panelEl.querySelectorAll('[name=co-step]')) {
    r.addEventListener('change', () => {
      for (const t of panelEl.querySelectorAll('.co-tools')) t.hidden = t.dataset.step !== step();
      canvas.style.cursor = 'default';
      sizeCanvas();
    });
  }
  panelEl.closest('dialog').addEventListener('keydown', (e) => {
    if (panelEl.hidden || step() !== 'paint') return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); doUndo(); }
  });

  // ---------------------------------------------------------------------------
  // Drawing

  function sizeCanvas() {
    if (!picture) return;
    const box = canvas.parentElement.getBoundingClientRect();
    const maxW = Math.max(200, box.width), maxH = Math.max(160, Math.min(window.innerHeight * 0.42, 520));
    const k = Math.min(maxW / size.w, maxH / size.h);
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = `${Math.round(size.w * k)}px`;
    canvas.style.height = `${Math.round(size.h * k)}px`;
    canvas.width = Math.round(size.w * k * dpr);
    canvas.height = Math.round(size.h * k * dpr);
    shown.width = canvas.width; shown.height = canvas.height;
    view = { k: k * dpr, dpr };
    shownDirty = true;
  }

  function drawPaint(g) {
    const W = canvas.width, Ht = canvas.height;
    g.drawImage(picture, 0, 0, W, Ht);
    g.fillStyle = 'rgba(0, 0, 0, 0.62)';
    g.fillRect(0, 0, W, Ht);
    if (shownDirty) {
      const s = shown.getContext('2d');
      s.globalCompositeOperation = 'source-over';
      s.clearRect(0, 0, W, Ht);
      s.drawImage(picture, 0, 0, W, Ht);
      s.globalCompositeOperation = 'destination-in';
      s.drawImage(mask, 0, 0, W, Ht);
      shownDirty = false;
    }
    g.drawImage(shown, 0, 0);
    if (outline) {
      g.save();
      g.setTransform(view.k, 0, 0, view.k, 0, 0);
      g.strokeStyle = 'rgba(120, 200, 255, 0.9)';
      g.lineWidth = (1.5 * view.dpr) / view.k;
      g.stroke(outline);
      g.restore();
    }
    if (pointer) {
      g.beginPath();
      g.arc(pointer.x * view.k, pointer.y * view.k, brushRadius() * view.k, 0, Math.PI * 2);
      g.strokeStyle = brushErases() ? '#f88' : '#fff';
      g.lineWidth = 1.5 * view.dpr;
      g.stroke();
    }
  }

  function drawHoles(g) {
    const W = canvas.width, Ht = canvas.height, t = session.theme;
    // checks, so clear parts show
    const cell = 12 * view.dpr;
    for (let y = 0; y < Ht; y += cell) for (let x = 0; x < W; x += cell) {
      g.fillStyle = ((x + y) / cell) % 2 ? '#2b2b2b' : '#383838';
      g.fillRect(x, y, cell, cell);
    }
    const back = t.images['pumpkin-back'], p = t.images.pumpkin;
    if (back) g.drawImage(back.img, 0, 0, W, Ht);
    if (p) g.drawImage(p.img, 0, 0, W, Ht);
    const hs = 5 * view.dpr;
    holes().forEach((h, i) => {
      const col = h.role === 'left' ? '#ffd24a' : h.role === 'right' ? '#6fd3ff' : '#e0e0e0';
      g.save();
      g.setTransform(view.k, 0, 0, view.k, 0, 0);
      g.strokeStyle = col;
      g.lineWidth = ((i === selected ? 2.5 : 1.5) * view.dpr) / view.k;
      g.stroke(new Path2D(C.shapePath(h)));
      g.restore();
      // the eye's box (when it follows the shape) and the handles
      const b = C.shapeBounds(h);
      g.strokeStyle = 'rgba(120, 180, 255, 0.6)';
      g.setLineDash([4 * view.dpr, 4 * view.dpr]);
      g.lineWidth = view.dpr;
      g.strokeRect(b.x * view.k, b.y * view.k, b.w * view.k, b.h * view.k);
      g.setLineDash([]);
      g.fillStyle = col;
      const pts = h.shape === 'triangle' || h.shape === 'quad'
        ? C.parsePoints(h.points)
        : [[b.x, b.y], [b.x + b.w / 2, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h / 2], [b.x + b.w, b.y + b.h / 2], [b.x, b.y + b.h], [b.x + b.w / 2, b.y + b.h], [b.x + b.w, b.y + b.h]];
      for (const [x, y] of pts) g.fillRect(x * view.k - hs / 2, y * view.k - hs / 2, hs, hs);
      g.font = `${12 * view.dpr}px system-ui, sans-serif`;
      g.fillText(h.role === 'left' ? 'L' : h.role === 'right' ? 'R' : '', b.x * view.k + 3 * view.dpr, b.y * view.k - 4 * view.dpr);
    });
  }

  function draw() {
    if (!picture) return;
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.imageSmoothingEnabled = true;
    if (step() === 'paint') drawPaint(g); else drawHoles(g);
  }

  // ---------------------------------------------------------------------------
  // Open

  function open() {
    const t = session.theme;
    const p = t.images.pumpkin;
    picture = null; fileImage = null; pixels = null; undo = []; selected = -1;
    $('co-undo').disabled = true;
    $('co-pick-row').hidden = true;
    say('');
    const usable = p && p.owner === t.folder;
    for (const el of panelEl.querySelectorAll('.co-tools, .co-view, .td-steps, #co-remove, #co-png')) el.hidden = !usable;
    if (!usable) {
      say(p ? 'This theme uses the base theme\'s pumpkin. Put a pumpkin picture in the theme\'s folder (and run make-themes) to cut it out here.'
        : 'This theme has no pumpkin picture.');
      return;
    }
    for (const tl of panelEl.querySelectorAll('.co-tools')) tl.hidden = tl.dataset.step !== step();
    picture = p.original || p.img;
    size = { w: picture.naturalWidth, h: picture.naturalHeight };
    ms = Math.min(1, MASK_MAX / Math.max(size.w, size.h));
    mask.width = Math.max(1, Math.round(size.w * ms));
    mask.height = Math.max(1, Math.round(size.h * ms));
    const cut = C.clean(edit().cutout);
    outline = cut && cut.outline ? new Path2D(cut.outline) : null;
    const g = mask.getContext('2d', { willReadFrequently: true });
    g.clearRect(0, 0, mask.width, mask.height);
    if (outline) {
      g.save();
      g.setTransform((mask.width / cut.size.w), 0, 0, (mask.height / cut.size.h), 0, 0);
      g.fillStyle = '#fff';
      g.fill(outline, 'evenodd');
      g.restore();
    }
    shownDirty = true;
    buildHoles();
  }

  H.configure.panels.cutout = { open, show: sizeCanvas, draw };
})(globalThis.H128 = globalThis.H128 || {});
