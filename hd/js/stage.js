/*
 * stage.js - HD: what is on screen, and where.
 *
 * Positions are fractions of the screen (0-1, the centre of each sprite), so
 * a resize never disturbs a routine. The eyes are different: they use the
 * C128 eye coordinates (x 115-135, y 135-148, home 125,145; the right eye
 * 97 further right), mapped onto each eye's area of the pumpkin, so the
 * ported routines move them exactly as before.
 *
 * Layout: the background covers the screen; each theme's pictures are drawn
 * at the background's scale (so they keep their size against it); the
 * pumpkin is centred, and made smaller if needed to leave a margin round it
 * (the eyes go with it).
 */
(function (H) {
  'use strict';

  // C128 eye coordinates (sprite 1; sprite 2 is RIGHT_EYE_OFFSET further right)
  const EYE = { minX: 115, maxX: 135, minY: 135, maxY: 148, homeX: 125, homeY: 145 };
  const RIGHT_EYE_OFFSET = 97;
  // Eye frames in the eye sprite sheet
  const EYE_FRAME = { normal: 0, pupil: 1, red: 2, redPupil: 3 };

  /** A sprite on the stage. */
  function makeActor(name, sheet) {
    return {
      name, sheet,          // sheet: 'witch', 'ghost', ..., or 'candy' (with candy: index)
      candy: 0,
      visible: false,
      x: 0, y: 0,           // centre, as fractions of the screen
      vx: 0, vy: 0,         // motion in screen fractions per second (stepped 60 times a second)
      frame: 0,             // current animation frame
      animate: false,       // advance frames on the animation clock
      tick: 0,              // animation clock ticks since the last frame change
      flip: false,          // mirrored (facing the other way from its picture)
      tint: null,           // [r, g, b] or null
      rotation: 0,          // degrees
      spin: 0,              // degrees per second
      layer: 'front',       // 'back' (behind the pumpkin, like the witch) or 'front'
    };
  }

  const stage = {
    EYE, RIGHT_EYE_OFFSET, EYE_FRAME,
    PUMPKIN_MARGIN: 0.02,
    theme: null,              // the loaded theme (themes.load)
    W: 1, H: 1,               // screen size in device pixels
    actors: [],               // drawn in this order (within their layer)
    eyes: {
      left: { x: EYE.homeX, y: EYE.homeY },
      right: { x: EYE.homeX + RIGHT_EYE_OFFSET, y: EYE.homeY },
      red: false,             // red eye rings
      pupil: false,           // pupils showing (flashing)
      visible: true,
      free: null,             // Cheshire roaming eyes: {left: {x, y}, right: {x, y}} in screen fractions, or null
    },
    pumpkinVisible: true,
    flash: null,              // lightning: a colour [r, g, b] covering the background and pumpkin, or null
    animClock: 0,             // seconds since the last animation tick

    actor(name) { return this.actors.find((a) => a.name === name) || null; },

    add(name, sheet, props = {}) {
      let a = this.actor(name);
      if (!a) { a = makeActor(name, sheet); this.actors.push(a); }
      Object.assign(a, { sheet }, props);
      return a;
    },

    remove(name) { this.actors = this.actors.filter((a) => a.name !== name); },

    setTheme(theme) { this.theme = theme; },
    resize(w, h) { this.W = Math.max(1, w); this.H = Math.max(1, h); },

    /** The sheet (loaded picture) an actor is drawn from. */
    sheetOf(a) {
      const t = this.theme;
      if (!t) return null;
      if (a.sheet === 'candy') return t.candyImages.length ? t.candyImages[a.candy % t.candyImages.length] : null;
      return t.images[a.sheet] || null;
    },

    /** Animation settings of an actor's sprite. */
    spriteSettings(a) {
      return (this.theme && this.theme.sprites[a.sheet]) || { step: 1 };
    },

    // ---- layout ----

    /** Screen pixels per picture pixel for pictures made by `owner` (the cover scale of its background). */
    scaleFor(owner) {
      const t = this.theme;
      if (!t) return 1;
      const own = t.images.background && t.images.background.owner === owner ? t.images.background : t.baseBackground;
      const bg = owner === 'base' ? t.baseBackground : own;
      if (!bg) return Math.min(this.W / 320, this.H / 200);
      return Math.max(this.W / bg.img.naturalWidth, this.H / bg.img.naturalHeight);
    },

    /** Size of an actor on screen in pixels: {w, h}. */
    actorSize(a) {
      const s = this.sheetOf(a);
      if (!s) return { w: 0, h: 0 };
      const k = this.scaleFor(s.owner);
      return { w: s.fw * k, h: s.fh * k };
    },

    /** Half the actor's size as fractions of the screen: {hx, hy} (for placing it just off screen). */
    halfSize(a) {
      const { w, h } = this.actorSize(a);
      return { hx: w / 2 / this.W, hy: h / 2 / this.H };
    },

    /**
     * Where the pumpkin is drawn: {x, y, w, h, scale} in screen pixels. Centred,
     * at its background's scale, but made smaller if needed so there is a
     * margin of PUMPKIN_MARGIN (a fraction of the screen width) all round.
     */
    pumpkinRect() {
      const p = this.theme && this.theme.images.pumpkin;
      if (!p) return { x: this.W / 2, y: this.H / 2, w: 0, h: 0, scale: 1 };
      const m = this.PUMPKIN_MARGIN * this.W;
      const fit = Math.min((this.W - 2 * m) / p.img.naturalWidth, (this.H - 2 * m) / p.img.naturalHeight);
      const k = Math.max(0.01, Math.min(this.scaleFor(p.owner), fit));
      const w = p.img.naturalWidth * k, h = p.img.naturalHeight * k;
      return { x: (this.W - w) / 2, y: (this.H - h) / 2, w, h, scale: k };
    },

    /** An eye's area on screen: {x, y, w, h}. */
    eyeArea(side) {
      const p = this.pumpkinRect();
      const r = this.theme.eyes[side];
      return { x: p.x + r.x * p.scale, y: p.y + r.y * p.scale, w: r.w * p.scale, h: r.h * p.scale };
    },

    /** Screen position (pixels) of an eye's centre from its C128 coordinates. */
    eyeCentre(side) {
      const e = this.eyes;
      if (e.free) return { x: e.free[side].x * this.W, y: e.free[side].y * this.H };
      const pos = e[side];
      const area = this.eyeArea(side);
      const home = this.theme.eyes.home || { x: 0.5, y: 10 / 13 };
      const ex = side === 'right' ? pos.x - RIGHT_EYE_OFFSET : pos.x;
      // piecewise: min..home..max maps to 0..home..1 of the area
      const u = ex <= EYE.homeX
        ? home.x * (ex - EYE.minX) / (EYE.homeX - EYE.minX)
        : home.x + (1 - home.x) * (ex - EYE.homeX) / (EYE.maxX - EYE.homeX);
      const v = pos.y <= EYE.homeY
        ? home.y * (pos.y - EYE.minY) / (EYE.homeY - EYE.minY)
        : home.y + (1 - home.y) * (pos.y - EYE.homeY) / (EYE.maxY - EYE.homeY);
      return { x: area.x + u * area.w, y: area.y + v * area.h };
    },

    /** Size of an eye on screen: its own size, or (when the eye and pumpkin come from different themes) base's eye-to-area ratio. */
    eyeSize() {
      const t = this.theme;
      const eye = t.images.eye;
      if (!eye) return { w: 0, h: 0 };
      const pumpkinOwner = t.images.pumpkin ? t.images.pumpkin.owner : 'base';
      if (eye.owner === pumpkinOwner || !t.baseEye) {
        const k = eye.owner === pumpkinOwner ? this.pumpkinRect().scale : this.scaleFor(eye.owner);
        return { w: eye.fw * k, h: eye.fh * k };
      }
      const area = this.eyeArea('left');
      const baseRatio = t.baseEye.fw / t.baseSettings.eyes.left.w;
      const w = area.w * baseRatio;
      return { w, h: w * eye.fh / eye.fw };
    },

    eyeFrame() {
      const e = this.eyes;
      return e.red ? (e.pupil ? EYE_FRAME.redPupil : EYE_FRAME.red) : (e.pupil ? EYE_FRAME.pupil : EYE_FRAME.normal);
    },

    // ---- time ----

    /** Move everything by one 1/60 s step. */
    step(dt = 1 / 60) {
      for (const a of this.actors) {
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.rotation = (a.rotation + a.spin * dt) % 360;
      }
      for (const hook of this.stepHooks) hook(dt);
    },
    stepHooks: [],

    /** Advance animation frames: called on the animation clock (theme frame rate). */
    animTick() {
      for (const a of this.actors) {
        if (!a.animate) continue;
        const s = this.sheetOf(a);
        if (!s || s.frames < 2) continue;
        const step = Math.max(1, Math.min(8, this.spriteSettings(a).step | 0 || 1));
        if (++a.tick >= step) { a.tick = 0; a.frame = (a.frame + 1) % s.frames; }
      }
    },
  };

  H.stage = stage;
})(globalThis.H128 = globalThis.H128 || {});
