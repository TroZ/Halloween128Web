/*
 * gif.js - HD: decodes GIF pictures into whole frames, so animated GIFs can
 * play on the canvas. (Browsers draw only an animated picture's first frame
 * onto a canvas.)
 *
 *   H.gif.decode(bytes) -> {width, height, frames: [{rgba, delay}]}
 *
 * Each frame is the full picture as it shows at that point (RGBA, after the
 * GIF's own disposal rules), with how long it shows, in milliseconds.
 */
(function (H) {
  'use strict';

  /** LZW-decode n palette indices. */
  function lzw(minSize, data, n) {
    const out = new Uint8Array(n);
    const clear = 1 << minSize, eoi = clear + 1;
    const prefix = new Int16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
    for (let i = 0; i < clear; i++) { prefix[i] = -1; suffix[i] = i; }
    let size = minSize + 1, mask = (1 << size) - 1, avail = clear + 2, old = -1, first = 0;
    let acc = 0, bits = 0, p = 0, op = 0;
    while (op < n) {
      while (bits < size) {
        if (p >= data.length) return out;              // ran out: the rest stays index 0
        acc |= data[p++] << bits;
        bits += 8;
      }
      let code = acc & mask;
      acc >>>= size;
      bits -= size;
      if (code === clear) { size = minSize + 1; mask = (1 << size) - 1; avail = clear + 2; old = -1; continue; }
      if (code === eoi) break;
      if (old === -1) {
        if (code >= clear) continue;
        out[op++] = code;
        old = first = code;
        continue;
      }
      const thisCode = code;
      let sp = 0;
      if (code >= avail) { stack[sp++] = first; code = old; }       // the code being defined right now
      while (code >= clear) { stack[sp++] = suffix[code]; code = prefix[code]; }
      first = code;
      stack[sp++] = first;
      if (avail < 4096) {
        prefix[avail] = old;
        suffix[avail] = first;
        avail++;
        if ((avail & mask) === 0 && avail < 4096) { size++; mask = (1 << size) - 1; }
      }
      old = thisCode;
      while (sp > 0 && op < n) out[op++] = stack[--sp];
    }
    return out;
  }

  /** Rows of an interlaced picture in the order they are stored. */
  function interlacedRows(h) {
    const rows = [];
    for (const [start, stepY] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = start; y < h; y += stepY) rows.push(y);
    return rows;
  }

  function decode(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const sig = String.fromCharCode(...b.subarray(0, 6));
    if (sig !== 'GIF87a' && sig !== 'GIF89a') throw new Error('not a GIF');
    let p = 6;
    const u16 = () => { const v = b[p] | (b[p + 1] << 8); p += 2; return v; };
    const width = u16(), height = u16();
    const packed = b[p++];
    p += 2;                                                   // background colour, aspect
    const readPalette = (count) => { const pal = b.subarray(p, p + count * 3); p += count * 3; return pal; };
    const globalPal = packed & 0x80 ? readPalette(1 << ((packed & 7) + 1)) : null;
    const subBlocks = () => {
      const parts = [];
      let total = 0;
      while (p < b.length) {
        const len = b[p++];
        if (!len) break;
        parts.push(b.subarray(p, p + len));
        total += len;
        p += len;
      }
      const data = new Uint8Array(total);
      let o = 0;
      for (const part of parts) { data.set(part, o); o += part.length; }
      return data;
    };

    const canvas = new Uint8ClampedArray(width * height * 4);   // starts clear
    const frames = [];
    let gce = { disposal: 0, delay: 0, transparent: -1 };
    while (p < b.length) {
      const block = b[p++];
      if (block === 0x3b) break;                                // end
      if (block === 0x21) {                                     // extension
        const label = b[p++];
        if (label === 0xf9) {
          const data = subBlocks();
          gce = { disposal: (data[0] >> 2) & 7, delay: data[1] | (data[2] << 8), transparent: data[0] & 1 ? data[3] : -1 };
        } else subBlocks();
        continue;
      }
      if (block !== 0x2c) break;                                // not a picture: stop
      const left = u16(), top = u16(), w = u16(), h = u16();
      const ip = b[p++];
      const pal = ip & 0x80 ? readPalette(1 << ((ip & 7) + 1)) : globalPal;
      const minSize = b[p++];
      const idx = lzw(minSize, subBlocks(), w * h);
      const saved = gce.disposal === 3 ? canvas.slice() : null;
      const rows = ip & 0x40 ? interlacedRows(h) : null;
      if (pal) {
        for (let r = 0; r < h; r++) {
          const y = top + (rows ? rows[r] : r);
          if (y >= height) continue;
          for (let x = 0; x < w; x++) {
            const k = idx[r * w + x];
            if (k === gce.transparent || left + x >= width) continue;
            const o = (y * width + left + x) * 4;
            canvas[o] = pal[k * 3]; canvas[o + 1] = pal[k * 3 + 1]; canvas[o + 2] = pal[k * 3 + 2]; canvas[o + 3] = 255;
          }
        }
      }
      // like browsers: a delay under 0.02 s shows for 0.1 s
      frames.push({ rgba: canvas.slice(), delay: gce.delay < 2 ? 100 : gce.delay * 10 });
      if (gce.disposal === 2) {
        for (let y = top; y < Math.min(height, top + h); y++) canvas.fill(0, (y * width + left) * 4, (y * width + Math.min(width, left + w)) * 4);
      } else if (saved) canvas.set(saved);
      gce = { disposal: 0, delay: 0, transparent: -1 };
    }
    return { width, height, frames };
  }

  H.gif = { decode, lzw };
})(globalThis.H128 = globalThis.H128 || {});
