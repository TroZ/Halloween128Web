/**
 * A small GIF89a encoder for tests: looping, with each frame's place, delay,
 * disposal, transparent colour and interlacing.
 */
export interface GifFrame {
  indices: Uint8Array;            // palette indices, w x h
  x?: number;
  y?: number;
  w: number;
  h: number;
  delayCs?: number;               // hundredths of a second
  disposal?: number;              // 0/1 keep, 2 clear to transparent, 3 restore previous
  transparent?: number;           // palette index drawn as clear
  interlace?: boolean;
}

export function encodeGif(width: number, height: number, palette: number[][], frames: GifFrame[]): Uint8Array {
  const out: number[] = [];
  const u16 = (v: number) => out.push(v & 255, v >> 8);
  const bits = Math.max(2, Math.ceil(Math.log2(Math.max(2, palette.length))));
  out.push(...new TextEncoder().encode("GIF89a"));
  u16(width); u16(height);
  out.push(0x80 | ((bits - 1) << 4) | (bits - 1), 0, 0);
  for (let i = 0; i < 1 << bits; i++) out.push(...(palette[i] || [0, 0, 0]));
  out.push(0x21, 0xff, 11, ...new TextEncoder().encode("NETSCAPE2.0"), 3, 1, 0, 0, 0);
  for (const f of frames) {
    const t = f.transparent ?? -1;
    out.push(0x21, 0xf9, 4, ((f.disposal ?? 0) << 2) | (t >= 0 ? 1 : 0));
    u16(f.delayCs ?? 10);
    out.push(t >= 0 ? t : 0, 0);
    out.push(0x2c); u16(f.x ?? 0); u16(f.y ?? 0); u16(f.w); u16(f.h); out.push(f.interlace ? 0x40 : 0);
    let px = f.indices;
    if (f.interlace) {
      const rows: number[] = [];
      for (const [s, st] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = s; y < f.h; y += st) rows.push(y);
      px = new Uint8Array(f.w * f.h);
      rows.forEach((y, r) => px.set(f.indices.subarray(y * f.w, (y + 1) * f.w), r * f.w));
    }
    out.push(bits);
    const data = lzw(px, bits);
    for (let i = 0; i < data.length; i += 255) { const c = data.slice(i, i + 255); out.push(c.length, ...c); }
    out.push(0);
  }
  out.push(0x3b);
  return new Uint8Array(out);
}

function lzw(px: Uint8Array, min: number): number[] {
  const clear = 1 << min, end = clear + 1;
  let codeSize = min + 1, next = end + 1;
  let dict = new Map<string, number>();
  const bytes: number[] = [];
  let acc = 0, n = 0;
  const emit = (c: number) => {
    acc |= c << n; n += codeSize;
    while (n >= 8) { bytes.push(acc & 255); acc >>>= 8; n -= 8; }
  };
  const codeOf = (s: string) => (s.includes(",") ? dict.get(s)! : Number(s));
  emit(clear);
  let cur = String(px[0]);
  for (let i = 1; i < px.length; i++) {
    const key = cur + "," + px[i];
    if (dict.has(key)) { cur = key; continue; }
    emit(codeOf(cur));
    if (next < 4096) {
      dict.set(key, next++);
      if (next > 1 << codeSize && codeSize < 12) codeSize++;
    } else {
      emit(clear);
      dict = new Map(); codeSize = min + 1; next = end + 1;
    }
    cur = String(px[i]);
  }
  emit(codeOf(cur));
  emit(end);
  if (n > 0) bytes.push(acc & 255);
  return bytes;
}
