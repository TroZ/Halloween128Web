/*
 * cutout.js - HD: cutting a pumpkin out of its picture.
 *
 * A theme's settings may hold a cut-out for its pumpkin picture:
 *
 *   "cutout": {
 *     "size": {"w": 1600, "h": 1200},          the picture size it was made for
 *     "outline": "M12 30L...Z",                the pumpkin's outline (SVG path data)
 *     "holes": [                               shapes cut out of the pumpkin
 *       {"role": "left", "shape": "ellipse", "x": 400, "y": 380, "w": 160, "h": 110},
 *       {"role": "right", "shape": "triangle", "points": "900,380 1060,490 880,500"},
 *       {"role": "other", "shape": "quad", "points": "..."}
 *     ]
 *   }
 *
 * Everything outside the outline and inside the holes becomes transparent
 * when the picture loads. That is done by drawing (no reading of pixels), so
 * it works for pages opened from disk too. Only making the outline (painting,
 * then refining the edge in the Configure Theme dialog) reads pixels.
 *
 * The functions on arrays (refine, traceOutline, ...) don't need a browser.
 */
(function (H) {
  'use strict';

  const SHAPES = ['rect', 'ellipse', 'triangle', 'quad'];
  const ROLES = ['left', 'right', 'other'];
  const r1 = (v) => Math.round(v * 10) / 10;

  // ---------------------------------------------------------------------------
  // Hole shapes
  // ---------------------------------------------------------------------------

  /** "x,y x,y ..." to [[x, y], ...]. */
  function parsePoints(s) {
    const out = [];
    for (const pair of String(s || '').trim().split(/\s+/)) {
      const [x, y] = pair.split(',').map(Number);
      if (Number.isFinite(x) && Number.isFinite(y)) out.push([x, y]);
    }
    return out;
  }
  const formatPoints = (pts) => pts.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ');
  const isPoly = (h) => h.shape === 'triangle' || h.shape === 'quad';
  const pointCount = (shape) => (shape === 'triangle' ? 3 : 4);

  /** The smallest upright box around a hole: {x, y, w, h}. */
  function shapeBounds(h) {
    if (!isPoly(h)) return { x: h.x, y: h.y, w: h.w, h: h.h };
    const pts = parsePoints(h.points);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  /** A hole of the given shape filling the box b. */
  function shapeIn(shape, b, role) {
    const { x, y, w, h } = b;
    if (shape === 'triangle') return { role, shape, points: formatPoints([[x + w / 2, y], [x + w, y + h], [x, y + h]]) };
    if (shape === 'quad') {
      return { role, shape, points: formatPoints([[x + w * 0.15, y], [x + w * 0.85, y], [x + w, y + h], [x, y + h]]) };
    }
    return { role, shape: shape === 'ellipse' ? 'ellipse' : 'rect', x: r1(x), y: r1(y), w: r1(w), h: r1(h) };
  }

  /** SVG path data for a hole. */
  function shapePath(h) {
    if (isPoly(h)) {
      const pts = parsePoints(h.points);
      return pts.length < 3 ? '' : 'M' + pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L') + 'Z';
    }
    const { x, y, w, h: ht } = h;
    if (h.shape === 'ellipse') {
      const rx = w / 2, ry = ht / 2, cy = y + ry;
      return `M${r1(x)} ${r1(cy)}A${r1(rx)} ${r1(ry)} 0 1 0 ${r1(x + w)} ${r1(cy)}A${r1(rx)} ${r1(ry)} 0 1 0 ${r1(x)} ${r1(cy)}Z`;
    }
    return `M${r1(x)} ${r1(y)}H${r1(x + w)}V${r1(y + ht)}H${r1(x)}Z`;
  }

  /**
   * Move or resize a box. handle: 'move', or the edges/corners it drags
   * ('n', 'se', ...). Kept inside bounds {w, h}, never smaller than min.
   */
  function dragBox(r, handle, dx, dy, bounds, min = 2) {
    const { x, y, w, h } = r;
    if (handle === 'move') {
      return {
        x: Math.max(0, Math.min(bounds.w - w, x + dx)),
        y: Math.max(0, Math.min(bounds.h - h, y + dy)),
        w, h,
      };
    }
    const x2 = x + w, y2 = y + h;
    let nx = x, ny = y, nx2 = x2, ny2 = y2;
    if (handle.includes('w')) nx = Math.max(0, Math.min(x2 - min, x + dx));
    if (handle.includes('e')) nx2 = Math.min(bounds.w, Math.max(x + min, x2 + dx));
    if (handle.includes('n')) ny = Math.max(0, Math.min(y2 - min, y + dy));
    if (handle.includes('s')) ny2 = Math.min(bounds.h, Math.max(y + min, y2 + dy));
    return { x: nx, y: ny, w: nx2 - nx, h: ny2 - ny };
  }

  /** Is (px, py) inside the polygon pts? */
  function inPolygon(pts, px, py) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  /**
   * Which part of a hole is at (px, py): a corner number (0, 1, ...) of a
   * triangle or quadrilateral, an edge or corner ('n', 'se', ...) of a
   * rectangle or ellipse's box, 'move' inside, or null.
   */
  function hitShape(h, px, py, tol) {
    if (isPoly(h)) {
      const pts = parsePoints(h.points);
      for (let i = 0; i < pts.length; i++) {
        if (Math.abs(px - pts[i][0]) <= tol && Math.abs(py - pts[i][1]) <= tol) return i;
      }
      return inPolygon(pts, px, py) ? 'move' : null;
    }
    const { x, y, w, h: ht } = h;
    if (px < x - tol || px > x + w + tol || py < y - tol || py > y + ht + tol) return null;
    let v = '', hz = '';
    if (Math.abs(py - y) <= tol) v = 'n'; else if (Math.abs(py - (y + ht)) <= tol) v = 's';
    if (Math.abs(px - x) <= tol) hz = 'w'; else if (Math.abs(px - (x + w)) <= tol) hz = 'e';
    return v || hz ? v + hz : 'move';
  }

  /** A hole dragged by its part `handle` (from hitShape) by (dx, dy), inside bounds {w, h}. */
  function dragShape(h, handle, dx, dy, bounds) {
    const clampX = (v) => Math.max(0, Math.min(bounds.w, v)), clampY = (v) => Math.max(0, Math.min(bounds.h, v));
    if (isPoly(h)) {
      let pts = parsePoints(h.points);
      if (handle === 'move') {
        const b = shapeBounds(h);
        const mx = Math.max(-b.x, Math.min(bounds.w - b.x - b.w, dx));
        const my = Math.max(-b.y, Math.min(bounds.h - b.y - b.h, dy));
        pts = pts.map(([x, y]) => [x + mx, y + my]);
      } else if (typeof handle === 'number' && pts[handle]) {
        pts[handle] = [clampX(pts[handle][0] + dx), clampY(pts[handle][1] + dy)];
      }
      return { ...h, points: formatPoints(pts) };
    }
    const b = dragBox(h, handle, dx, dy, bounds);
    return { ...h, x: r1(b.x), y: r1(b.y), w: r1(b.w), h: r1(b.h) };
  }

  /** Tidy a cut-out for saving (null if there is nothing to it). */
  function clean(c) {
    if (!c || typeof c !== 'object') return null;
    const size = c.size && c.size.w > 0 && c.size.h > 0 ? { w: Math.round(c.size.w), h: Math.round(c.size.h) } : null;
    if (!size) return null;
    const holes = [];
    for (const h of Array.isArray(c.holes) ? c.holes : []) {
      if (!h || !SHAPES.includes(h.shape)) continue;
      const role = ROLES.includes(h.role) ? h.role : 'other';
      if (isPoly(h)) {
        const pts = parsePoints(h.points);
        if (pts.length !== pointCount(h.shape)) continue;
        holes.push({ role, shape: h.shape, points: formatPoints(pts) });
      } else if ([h.x, h.y, h.w, h.h].every(Number.isFinite) && h.w > 0 && h.h > 0) {
        holes.push({ role, shape: h.shape, x: r1(h.x), y: r1(h.y), w: r1(h.w), h: r1(h.h) });
      }
    }
    const outline = typeof c.outline === 'string' && /\d/.test(c.outline) ? c.outline : '';
    if (!outline && !holes.length) return null;
    return { size, outline, holes };
  }

  // ---------------------------------------------------------------------------
  // Masks (Uint8Array, 1 = pumpkin), w x h
  // ---------------------------------------------------------------------------

  /** Distance (chamfer, roughly pixels) from each pixel with mask == want to the nearest pixel without. */
  function distanceTo(mask, w, h, want) {
    const INF = 1e9, d = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) d[i] = mask[i] === want ? INF : 0;
    const A = 1, B = Math.SQRT2;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!d[i]) continue;
        let v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + A);
        if (y > 0) {
          v = Math.min(v, d[i - w] + A);
          if (x > 0) v = Math.min(v, d[i - w - 1] + B);
          if (x < w - 1) v = Math.min(v, d[i - w + 1] + B);
        }
        d[i] = v;
      }
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        if (!d[i]) continue;
        let v = d[i];
        if (x < w - 1) v = Math.min(v, d[i + 1] + A);
        if (y < h - 1) {
          v = Math.min(v, d[i + w] + A);
          if (x < w - 1) v = Math.min(v, d[i + w + 1] + B);
          if (x > 0) v = Math.min(v, d[i + w - 1] + B);
        }
        d[i] = v;
      }
    }
    return d;
  }

  /** Label 4-connected regions of pixels with mask == want. Returns {labels (0 = none), count}. */
  function regions(mask, w, h, want) {
    const labels = new Int32Array(w * h);
    let count = 0;
    const stack = [];
    for (let s = 0; s < w * h; s++) {
      if (labels[s] || mask[s] !== want) continue;
      labels[s] = ++count;
      stack.push(s);
      while (stack.length) {
        const i = stack.pop();
        const x = i % w;
        const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < w * (h - 1) ? i + w : -1];
        for (const j of nb) {
          if (j >= 0 && !labels[j] && mask[j] === want) { labels[j] = count; stack.push(j); }
        }
      }
    }
    return { labels, count };
  }

  /** Fill gaps inside the pumpkin: background that doesn't reach the picture's edge. */
  function fillHoles(mask, w, h) {
    const { labels } = regions(mask, w, h, 0);
    const edge = new Set();
    for (let x = 0; x < w; x++) { edge.add(labels[x]); edge.add(labels[(h - 1) * w + x]); }
    for (let y = 0; y < h; y++) { edge.add(labels[y * w]); edge.add(labels[y * w + w - 1]); }
    const out = new Uint8Array(mask);
    for (let i = 0; i < w * h; i++) if (!out[i] && !edge.has(labels[i])) out[i] = 1;
    return out;
  }

  /** Smooth a mask: each pixel becomes the majority of the (2r+1)^2 square around it. */
  function smoothMask(mask, w, h, r) {
    if (r < 1) return new Uint8Array(mask);
    const S = new Int32Array((w + 1) * (h + 1));          // summed-area table
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += mask[y * w + x];
        S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row;
      }
    }
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const sum = S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0];
        out[y * w + x] = sum * 2 > (x1 - x0) * (y1 - y0) ? 1 : 0;
      }
    }
    return out;
  }

  const BINS = 16;                     // colour histogram: 16 levels per channel
  const bin = (rgba, i) => ((rgba[i] >> 4) << 8) | ((rgba[i + 1] >> 4) << 4) | (rgba[i + 2] >> 4);

  /** Colour histogram of the chosen pixels, blurred a little so near colours count too; as probabilities. */
  function histogram(rgba, pick, n) {
    const raw = new Float32Array(BINS ** 3);
    let total = 0;
    for (let i = 0; i < n; i++) if (pick(i)) { raw[bin(rgba, i * 4)]++; total++; }
    const out = new Float32Array(BINS ** 3);
    for (let r = 0; r < BINS; r++) for (let g = 0; g < BINS; g++) for (let b = 0; b < BINS; b++) {
      let s = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dg = -1; dg <= 1; dg++) for (let db = -1; db <= 1; db++) {
        const R = r + dr, G = g + dg, B = b + db;
        if (R < 0 || G < 0 || B < 0 || R >= BINS || G >= BINS || B >= BINS) continue;
        s += raw[(R << 8) | (G << 4) | B] * (dr || dg || db ? 0.35 : 1);
      }
      out[(r << 8) | (g << 4) | b] = s;
    }
    const sum = out.reduce((a, v) => a + v, 0) || 1;
    const floor = 0.5 / (BINS ** 3);
    for (let i = 0; i < out.length; i++) out[i] = out[i] / sum + floor;
    return { p: out, total };
  }

  /**
   * Refine a painted pumpkin mask to the picture's edges.
   *
   * rgba: the picture's pixels (w x h); mask: what was painted (1 = pumpkin).
   * Pixels deeper than `band` inside the painting are pumpkin, deeper than
   * `band` outside are background. Between, each pixel goes to whichever
   * colours it is more like (learned from just inside and just outside the
   * painted edge), nudged by how far it is from the painted edge and by
   * `bias` (more = more pumpkin). Then the edge is smoothed (`smooth`
   * pixels), stray specks are dropped and gaps inside are filled. Clear
   * pixels in the picture are always background.
   */
  function refine(rgba, mask, w, h, opts = {}) {
    const band = Math.max(1, opts.band ?? 10), bias = opts.bias ?? 0, smooth = Math.round(opts.smooth ?? 2);
    const n = w * h;
    let painted = 0;
    for (let i = 0; i < n; i++) painted += mask[i] ? 1 : 0;
    if (!painted || painted === n) return new Uint8Array(mask);

    const dIn = distanceTo(mask, w, h, 1), dOut = distanceTo(mask, w, h, 0);
    const clear = (i) => rgba[i * 4 + 3] < 128;
    const learn = (labels, near) => {
      const pick = (want, lo) => (i) => !clear(i) && labels[i] === want && near(i) >= lo && near(i) <= band * 3;
      let fg = histogram(rgba, pick(1, band), n), bg = histogram(rgba, pick(0, band), n);
      if (fg.total < 20) fg = histogram(rgba, (i) => !clear(i) && labels[i] === 1, n);
      if (bg.total < 20) bg = histogram(rgba, (i) => !clear(i) && labels[i] === 0, n);
      return { fg: fg.p, bg: bg.p };
    };
    const edgeDist = (i) => (mask[i] ? dIn[i] : dOut[i]);

    let out = new Uint8Array(mask);
    let model = learn(mask, edgeDist);
    for (let pass = 0; pass < 2; pass++) {
      const next = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        if (clear(i)) continue;
        if (mask[i] && dIn[i] > band) { next[i] = 1; continue; }
        if (!mask[i] && dOut[i] > band) continue;
        const b = bin(rgba, i * 4);
        const prior = mask[i] ? (1.5 * dIn[i]) / band : (-1.5 * dOut[i]) / band;
        next[i] = Math.log(model.fg[b]) - Math.log(model.bg[b]) + bias + prior > 0 ? 1 : 0;
      }
      out = next;
      if (pass === 0) model = learn(out, edgeDist);      // learn again from the first answer
    }

    out = smoothMask(out, w, h, smooth);
    // keep the pieces that hold some sure pumpkin (or, failing that, some painting)
    const { labels, count } = regions(out, w, h, 1);
    const keep = new Uint8Array(count + 1);
    let any = false;
    for (let i = 0; i < n; i++) if (labels[i] && mask[i] && dIn[i] > band) { keep[labels[i]] = 1; any = true; }
    if (!any) for (let i = 0; i < n; i++) if (labels[i] && mask[i]) keep[labels[i]] = 1;
    for (let i = 0; i < n; i++) out[i] = labels[i] && keep[labels[i]] ? 1 : 0;
    return fillHoles(out, w, h);
  }

  // ---------------------------------------------------------------------------
  // Outlines
  // ---------------------------------------------------------------------------

  /**
   * The outlines of a mask as polygons ([[x, y], ...], in pixel-corner
   * coordinates), following the pixel edges and then smoothing the steps
   * (edge midpoints) and simplifying (tol pixels). Filled even-odd, they
   * cover the mask.
   */
  function traceOutline(mask, w, h, tol = 0.7) {
    const W1 = w + 1;
    const next1 = new Int32Array(W1 * (h + 1)).fill(-1), next2 = new Int32Array(W1 * (h + 1)).fill(-1);
    const add = (ax, ay, bx, by) => {
      const a = ay * W1 + ax, b = by * W1 + bx;
      if (next1[a] < 0) next1[a] = b; else next2[a] = b;
    };
    // each pumpkin pixel's edges against background, clockwise (pumpkin on the right going round)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!mask[i]) continue;
        if (y === 0 || !mask[i - w]) add(x, y, x + 1, y);
        if (x === w - 1 || !mask[i + 1]) add(x + 1, y, x + 1, y + 1);
        if (y === h - 1 || !mask[i + w]) add(x + 1, y + 1, x, y + 1);
        if (x === 0 || !mask[i - 1]) add(x, y + 1, x, y);
      }
    }
    const polys = [];
    for (let start = 0; start < next1.length; start++) {
      while (next1[start] >= 0 || next2[start] >= 0) {
        const verts = [];
        let cur = start, dx = 0, dy = 0;
        do {
          verts.push(cur);
          let nxt;
          const a = next1[cur], b = next2[cur];
          if (a >= 0 && b >= 0) {
            // two ways on (pixels touching only at a corner): turn right, towards
            // the pumpkin, so pixels touching only at corners stay apart
            const target = cur + dx * W1 - dy;            // the step (-dy, dx)
            nxt = a === target ? a : b === target ? b : a;
          } else nxt = a >= 0 ? a : b;
          if (next1[cur] === nxt) next1[cur] = next2[cur], next2[cur] = -1;
          else next2[cur] = -1;
          dx = (nxt % W1) - (cur % W1);
          dy = Math.floor(nxt / W1) - Math.floor(cur / W1);
          cur = nxt;
        } while (cur !== start && (next1[cur] >= 0 || next2[cur] >= 0));
        if (verts.length < 4) continue;
        // midpoints of the unit edges turn stair steps into slopes
        const pts = verts.map((v, k) => {
          const u = verts[(k + 1) % verts.length];
          return [((v % W1) + (u % W1)) / 2, (Math.floor(v / W1) + Math.floor(u / W1)) / 2];
        });
        const simple = simplifyClosed(pts, tol);
        if (simple.length >= 3) polys.push(simple);
      }
    }
    return polys;
  }

  /** Douglas-Peucker on an open polyline. */
  function simplifyOpen(pts, tol) {
    if (pts.length < 3) return pts.slice();
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const [ax, ay] = pts[a], [bx, by] = pts[b];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      let best = -1, bestD = tol;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
        if (d > bestD) { bestD = d; best = i; }
      }
      if (best >= 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }

  /** Douglas-Peucker on a closed polygon (split at the point farthest from the first). */
  function simplifyClosed(pts, tol) {
    if (pts.length < 4) return pts.slice();
    let far = 0, farD = -1;
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]);
      if (d > farD) { farD = d; far = i; }
    }
    const a = simplifyOpen(pts.slice(0, far + 1), tol);
    const b = simplifyOpen([...pts.slice(far), pts[0]], tol);
    return [...a, ...b.slice(1, -1)];
  }

  /** SVG path data for polygons, scaled by k (mask pixels to picture pixels). */
  function outlinePath(polys, k = 1) {
    return polys.map((p) => 'M' + p.map(([x, y]) => `${r1(x * k)} ${r1(y * k)}`).join('L') + 'Z').join('');
  }

  // ---------------------------------------------------------------------------
  // Applying a cut-out (browser: drawing only)
  // ---------------------------------------------------------------------------

  /** A canvas that stands in for an <img> (the stage reads naturalWidth / naturalHeight). */
  function pictureCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.naturalWidth = w; c.naturalHeight = h;
    return c;
  }

  const sizeOf = (img) => ({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });

  /**
   * The picture with the cut-out applied: clear outside the outline, and
   * (unless `outlineOnly`, for a pumpkin-back) clear in the holes.
   */
  function cutPicture(img, cut, outlineOnly = false) {
    const { w, h } = sizeOf(img);
    const c = pictureCanvas(w, h);
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, w, h);
    g.setTransform(w / cut.size.w, 0, 0, h / cut.size.h, 0, 0);
    if (cut.outline) {
      g.globalCompositeOperation = 'destination-in';
      g.fill(new Path2D(cut.outline), 'evenodd');
    }
    if (!outlineOnly) {
      g.globalCompositeOperation = 'destination-out';
      for (const hole of cut.holes || []) { const d = shapePath(hole); if (d) g.fill(new Path2D(d)); }
    }
    return c;
  }

  /** A pumpkin-back for a cut-out pumpkin without one: black inside the outline (the eyes stay black). */
  function blackBack(img, cut) {
    const { w, h } = sizeOf(img);
    const c = pictureCanvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    if (cut.outline) {
      g.setTransform(w / cut.size.w, 0, 0, h / cut.size.h, 0, 0);
      g.fill(new Path2D(cut.outline), 'evenodd');
    } else g.fillRect(0, 0, w, h);
    return c;
  }

  H.cutout = {
    SHAPES, ROLES,
    parsePoints, formatPoints, shapeBounds, shapeIn, shapePath, dragBox, hitShape, dragShape, clean,
    distanceTo, regions, fillHoles, smoothMask, refine,
    traceOutline, simplifyClosed, outlinePath,
    pictureCanvas, cutPicture, blackBack,
  };
})(globalThis.H128 = globalThis.H128 || {});
