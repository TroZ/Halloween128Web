/*
 * render.js - HD: draws the stage on a canvas.
 *
 * Order: background (covering the screen), the witch (and anything else in
 * the back layer), pumpkin-back, the eyes, the pumpkin, then every other
 * sprite. Lightning covers the background and pumpkin with white; the eyes
 * and sprites stay visible, as on the C128.
 */
(function (H) {
  'use strict';
  const { stage } = H;

  // Tinted copies of pictures, made once per colour (drawing only: works for pages opened from disk).
  const tintCache = new WeakMap();
  function tinted(img, rgb) {
    const key = rgb.join(',');
    let byColour = tintCache.get(img);
    if (!byColour) { byColour = new Map(); tintCache.set(img, byColour); }
    let c = byColour.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = 'multiply';           // white becomes the colour, greys darker shades of it
      g.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
      g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'destination-in';     // keep the picture's own transparency
      g.drawImage(img, 0, 0);
      byColour.set(key, c);
    }
    return c;
  }

  // A pumpkin-back made from the pumpkin when a theme doesn't have one: black
  // wherever the pumpkin is, with its holes filled in (clear pixels that can't
  // be reached from the picture's edge). Pages opened from disk may not read
  // a picture's pixels; then the holes stay open apart from the eye areas.
  const backCache = new WeakMap();
  function madeBack(pumpkin, eyes) {
    let c = backCache.get(pumpkin.img);
    if (c) return c;
    const w = pumpkin.img.naturalWidth, h = pumpkin.img.naturalHeight;
    c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.drawImage(pumpkin.img, 0, 0);
    let filled = false;
    try {
      const img = g.getImageData(0, 0, w, h);
      img.data.set(insideMask(img.data, w, h));
      g.putImageData(img, 0, 0);
      filled = true;
    } catch (e) { /* the picture can't be read here */ }
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    if (!filled && eyes) {
      g.globalCompositeOperation = 'source-over';
      for (const r of [eyes.left, eyes.right]) g.fillRect(r.x - r.w / 2, r.y - r.h / 2, r.w * 2, r.h * 2);
    }
    backCache.set(pumpkin.img, c);
    return c;
  }

  /** RGBA (opaque black) for every pixel inside the picture's outline: not clear-and-reachable from the edge. */
  function insideMask(data, w, h) {
    const outside = new Uint8Array(w * h);
    const stack = [];
    const push = (x, y) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = y * w + x;
      if (outside[i] || data[i * 4 + 3] > 16) return;
      outside[i] = 1;
      stack.push(i);
    };
    for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
    for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
    while (stack.length) {
      const i = stack.pop();
      const x = i % w, y = (i / w) | 0;
      push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
    }
    const out = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) out[i * 4 + 3] = outside[i] ? 0 : 255;
    return out;
  }

  /** Draw frame `frame` of a sheet centred at (cx, cy), w x h pixels. */
  function drawFrame(ctx, sheet, frame, cx, cy, w, h, opts = {}) {
    const src = opts.tint ? tinted(sheet.img, opts.tint) : sheet.img;
    const f = Math.max(0, Math.min(sheet.frames - 1, frame | 0));
    ctx.save();
    ctx.imageSmoothingEnabled = !sheet.pixelated;
    ctx.translate(cx, cy);
    if (opts.rotation) ctx.rotate((opts.rotation * Math.PI) / 180);
    if (opts.flip) ctx.scale(-1, 1);
    ctx.drawImage(src, f * sheet.fw, 0, sheet.fw, sheet.fh, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  function drawActor(ctx, a) {
    if (!a.visible) return;
    const sheet = stage.sheetOf(a);
    if (!sheet) return;
    const { w, h } = stage.actorSize(a);
    drawFrame(ctx, sheet, a.frame, a.x * stage.W, a.y * stage.H, w, h, a);
  }

  function drawPicture(ctx, pic, rect) {
    ctx.save();
    ctx.imageSmoothingEnabled = !pic.pixelated;
    ctx.drawImage(pic.img, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
  }

  function render(ctx) {
    const W = stage.W, Ht = stage.H;
    const t = stage.theme;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, Ht);
    if (!t) return;

    // background, covering the screen (centred, cropped)
    const bg = t.images.background;
    if (bg) {
      const k = Math.max(W / bg.img.naturalWidth, Ht / bg.img.naturalHeight);
      const w = bg.img.naturalWidth * k, h = bg.img.naturalHeight * k;
      drawPicture(ctx, bg, { x: (W - w) / 2, y: (Ht - h) / 2, w, h });
    }
    if (stage.flash) {
      ctx.fillStyle = `rgb(${stage.flash.join(',')})`;
      ctx.fillRect(0, 0, W, Ht);
    }

    for (const a of stage.actors) if (a.layer === 'back') drawActor(ctx, a);

    const p = stage.pumpkinRect();
    const pumpkin = t.images.pumpkin;
    const showPumpkin = stage.pumpkinVisible && !stage.flash && pumpkin;
    if (showPumpkin) {
      const back = t.images['pumpkin-back'];
      if (back) drawPicture(ctx, back, p);
      else {
        ctx.save();
        ctx.imageSmoothingEnabled = !pumpkin.pixelated;
        ctx.drawImage(madeBack(pumpkin, t.eyes), p.x, p.y, p.w, p.h);
        ctx.restore();
      }
    }

    const eye = t.images.eye;
    if (eye && stage.eyes.visible) {
      const { w, h } = stage.eyeSize();
      const frame = stage.eyeFrame();
      for (const side of ['left', 'right']) {
        const c = stage.eyeCentre(side);
        drawFrame(ctx, eye, frame, c.x, c.y, w, h);
      }
    }

    if (showPumpkin) drawPicture(ctx, pumpkin, p);

    for (const a of stage.actors) if (a.layer !== 'back') drawActor(ctx, a);
  }

  H.render = render;
  H.render.tinted = tinted;
  H.render.insideMask = insideMask;
})(globalThis.H128 = globalThis.H128 || {});
