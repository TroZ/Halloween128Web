/*
 * program.js - HD: the Halloween program, driving the stage.
 *
 * A port of the Extended program (extended/js/halloween.js): the same
 * routines, in the same order, with the same timing (the same statement
 * costs on the virtual clock) and the same SID music. What changes:
 *
 *   - sprites are theme pictures on the stage instead of VIC-II sprites, and
 *     the eyes are one picture with four frames (normal, flashing pupil, red,
 *     red with flashing pupil) instead of ring and pupil sprites
 *   - the spider swaps its two frames and plays the theme's spider-move sound
 *     (a little higher each time) as it climbs; the ghost and thunder play
 *     the theme's sounds
 *   - the ghost is tinted instead of recoloured, and animates as it floats
 *   - candy pieces start at a random angle and spin as they fall
 *   - the BASIC sprite "interrupt" helpers (witch controller, eye tracker)
 *     run on the stage's 60-per-second step
 *
 * C128 positions are turned into screen positions so that a sprite that was
 * just off screen on the C128 is just off screen here, whatever its size.
 */
(function (H) {
  'use strict';
  const { stage: S, sid, sched } = H;
  const E = S.EYE;                      // eyes: x 115-135, y 135-148, home 125,145
  const OFF = S.RIGHT_EYE_OFFSET;       // the right eye is 97 further right

  // ---- Timing: the same statement costs as Classic and Extended ----
  const T = {
    STMT: 4, LOOP: 2.2, MOVSPR: 7, SPRITE: 7, COLOR: 4, GRAPHIC: 12, SOUND: 6, VOL: 3,
    FLASH_MIN: 40,
  };
  H.timing = T;
  const cost = (ms) => sched.cost(ms);
  const delay = (n) => cost(n * T.LOOP);                        // FOR D=1 TO n:NEXT D
  const R = (x) => Math.floor(Math.random() * x) + 1;           // DEF FN R(X)=INT(RND(1)*X)+1
  const vol = (n) => { sid.setVolume(n); return cost(T.VOL); };
  const sound = async (...a) => { await sid.sound(...a); await cost(T.SOUND); };
  const play = async (s) => { await sid.play(s); await cost(T.STMT); };
  const playTheme = (kind, rate) => (H.sounds ? H.sounds.play(kind, rate) : null);
  let NF = 0;                                                   // "no flash" flag (Mountain King)

  // VIC-II palette, for tints (C128 colour code c is PALETTE[c - 1])
  const PALETTE = [
    [0, 0, 0], [255, 255, 255], [136, 0, 0], [170, 255, 238], [204, 68, 204], [0, 204, 85],
    [0, 0, 170], [238, 238, 119], [221, 136, 85], [102, 68, 0], [255, 119, 119], [51, 51, 51],
    [119, 119, 119], [170, 255, 102], [0, 136, 255], [187, 187, 187],
  ];
  const colour = (code) => PALETTE[code - 1];

  // ---------------------------------------------------------------------------
  // C128 coordinates -> screen fractions
  // ---------------------------------------------------------------------------
  const C128_PX_PER_S = 30;            // MOVSPR speed 1: half a pixel per 1/60 s

  /** Centre x (screen fraction) of actor a for C128 sprite x (left edge; the sprite w pixels wide). */
  function mapX(a, x, w = 24) {
    const { hx } = S.halfSize(a);
    return -hx + ((x - (24 - w)) / (320 + w)) * (1 + 2 * hx);
  }
  /** Centre y (screen fraction) of actor a for C128 sprite y (top edge; h pixels high). */
  function mapY(a, y, h = 21) {
    const { hy } = S.halfSize(a);
    return -hy + ((y - (50 - h)) / (200 + h)) * (1 + 2 * hy);
  }
  /** Screen fractions per second across the screen for a C128 MOVSPR speed. */
  function speedX(a, speed, w = 24) {
    const { hx } = S.halfSize(a);
    return ((speed * C128_PX_PER_S) / (320 + w)) * (1 + 2 * hx);
  }
  /** Any part of the actor inside the screen (whether shown or not). */
  function inView(a) {
    const { hx, hy } = S.halfSize(a);
    return a.x + hx > 0 && a.x - hx < 1 && a.y + hy > 0 && a.y - hy < 1;
  }
  /** Face left (-1) or right (1): mirror the picture if it was drawn facing the other way. */
  function face(a, dir) {
    const drawn = S.spriteSettings(a).facing === 'right' ? 1 : -1;
    a.flip = dir !== drawn;
  }
  const show = (name, sheet, props) => S.add(name, sheet, {
    layer: 'front', frame: 0, tick: 0, animate: false, flip: false, tint: null,
    rotation: 0, spin: 0, vx: 0, vy: 0, visible: false, ...props,
  });

  // ---------------------------------------------------------------------------
  // Eyes
  // ---------------------------------------------------------------------------
  /** Place both eyes (C128 coordinates); the right eye may move independently. */
  function placeEyes(lx, ly, rx = lx + OFF, ry = ly) {
    S.eyes.left = { x: lx, y: ly };
    S.eyes.right = { x: rx, y: ry };
  }
  const setEyes = (lx, ly, rx, ry) => { placeEyes(lx, ly, rx, ry); return cost(4 * T.MOVSPR); };
  const eyeX = () => S.eyes.left.x;
  const eyeY = () => S.eyes.left.y;

  // ---- eye tracker: one pixel per axis every 2 jiffies toward a target ----
  const tracker = { target: null, tick: 0 };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /** Eye position that looks toward the named actor, or null while it is off screen. */
  function lookAt(name) {
    const a = S.actor(name);
    if (!a || !a.visible || !inView(a)) return null;
    // the point between the eyes at rest, as a screen fraction (not where they
    // are now: that moves as they do, and the target would flicker between two
    // places whenever the rounding sits on an edge)
    const l = S.eyeRestCentre('left'), r = S.eyeRestCentre('right');
    const midX = (l.x + r.x) / 2 / S.W, midY = (l.y + r.y) / 2 / S.H;
    const dx = (a.x - midX) * 320, dy = (a.y - midY) * 200;     // in C128 screen pixels, as Extended
    const x = E.homeX + clamp(Math.round(dx / 14), E.minX - E.homeX, E.maxX - E.homeX);
    const y = dy < 0
      ? E.homeY + Math.max(E.minY - E.homeY, Math.round(dy / 6))
      : E.homeY + Math.min(E.maxY - E.homeY, Math.round(dy / 20));
    return { x, y };
  }

  function trackerStep() {
    if (!tracker.target) return;
    if (++tracker.tick % 2) return;
    const t = tracker.target();
    if (!t) return;
    const x = eyeX(), y = eyeY();
    const nx = x + Math.sign(t.x - x), ny = y + Math.sign(t.y - y);
    if (nx !== x || ny !== y) placeEyes(nx, ny);
  }
  const track = (name) => { tracker.target = () => lookAt(name); };
  const eyesHome = () => eyeX() === E.homeX && eyeY() === E.homeY;

  /** Glide the eyes back to the centre, then stop the tracker. */
  async function eyesBackHome() {
    tracker.target = () => ({ x: E.homeX, y: E.homeY });
    for (let i = 0; i < 300 && !eyesHome(); i++) await cost(T.STMT * 4);
    if (!eyesHome()) placeEyes(E.homeX, E.homeY);
    tracker.target = null;
  }

  // ---------------------------------------------------------------------------
  // Witch: flies round behind the pumpkin. Each time she has left the screen,
  // pick 1-10: 1 wait for a crossing's time, then fly right; 2 turn and fly
  // left; otherwise fly right.
  // ---------------------------------------------------------------------------
  const WITCH_CROSS_JIFFIES = 344 / 0.5;          // (320 + 24) pixels at half a pixel per jiffy
  const WITCH_GAP = 168 / 344;                    // off-screen part of her lap, as a fraction of a crossing
  const witch = { dir: 1, wait: 0, wasVisible: false, decisions: [] };
  H.witch = witch;

  function flyWitch(dir) {
    const a = S.actor('witch');
    witch.dir = dir;
    face(a, dir);
    a.vx = dir * speedX(a, 1);
  }

  function witchStep() {
    const a = S.actor('witch');
    if (!a) return;
    if (witch.wait > 0) {
      if (--witch.wait === 0) flyWitch(1);
      return;
    }
    // her lap: off one side, on round (out of sight) and back in at the other
    const { hx } = S.halfSize(a);
    const gap = WITCH_GAP * (1 + 2 * hx);
    if (a.vx > 0 && a.x > 1 + hx + gap) a.x = -hx;
    else if (a.vx < 0 && a.x < -hx - gap) a.x = 1 + hx;
    const vis = inView(a);
    if (witch.wasVisible && !vis) {
      const r = R(10);
      if (r === 1) { a.vx = 0; witch.wait = WITCH_CROSS_JIFFIES; }
      else flyWitch(r === 2 ? -1 : 1);
      witch.decisions.push(r === 1 ? 'stop' : r === 2 ? 'left' : 'right');
      if (witch.decisions.length > 50) witch.decisions.shift();
    }
    witch.wasVisible = vis;
  }

  // ---- Cheshire roaming eyes: both eyes drift across the screen together ----
  const roam = { vx: 0, vy: 0 };
  function roamStep(dt) {
    const f = S.eyes.free;
    if (!f) return;
    const { w, h } = S.eyeSize();
    const mx = w / 2 / S.W, my = h / 2 / S.H;
    for (const side of ['left', 'right']) {
      const p = f[side];
      p.x += roam.vx * dt; p.y += roam.vy * dt;
      // like sprites on the C128, they come back round from the other side
      if (p.x > 1 + mx) p.x -= 1 + 2 * mx; else if (p.x < -mx) p.x += 1 + 2 * mx;
      if (p.y > 1 + my) p.y -= 1 + 2 * my; else if (p.y < -my) p.y += 1 + 2 * my;
    }
  }

  // ---------------------------------------------------------------------------
  // Set-up
  // ---------------------------------------------------------------------------
  function setupStage() {
    const e = S.eyes;
    placeEyes(E.homeX, E.homeY);
    e.red = false; e.pupil = false; e.visible = true; e.free = null;
    S.pumpkinVisible = true;
    S.flash = null;
    const a = show('witch', 'witch', { layer: 'back', animate: true });
    a.x = mapX(a, 0); a.y = mapY(a, 70);           // 630 MOVSPR5,0,70
    face(a, 1);
    a.visible = true;
  }

  /** Static first picture shown before the start. */
  H.initScreen = setupStage;

  // ---------------------------------------------------------------------------
  // Routines (original line numbers in comments)
  // ---------------------------------------------------------------------------

  // 1030-1120: eyes left (115) / centre (125) / right (135)
  async function eyesH(x2) {
    const x1 = eyeX(); await cost(T.STMT);
    if (R(3) === 1) await flashEyes();
    const s = x1 > x2 ? -1 : 1;
    for (let x3 = x1; s > 0 ? x3 <= x2 : x3 >= x2; x3 += s) {
      placeEyes(x3, E.homeY);
      await cost(4 * T.MOVSPR + T.LOOP);
    }
  }
  const eyesLeft = () => eyesH(115);
  const eyesCenter = () => eyesH(125);
  const eyesRight = () => eyesH(135);

  // 1150-1240: eyes up (135) / centre (145) / down (148)
  async function eyesV(y2) {
    const y1 = eyeY(); await cost(T.STMT);
    if (R(3) === 1) await flashEyes();
    const s = y1 > y2 ? -1 : 1;
    for (let y3 = y1; s > 0 ? y3 <= y2 : y3 >= y2; y3 += s) {
      placeEyes(E.homeX, y3);
      await cost(4 * T.MOVSPR + T.LOOP);
    }
  }
  const eyesUp = () => eyesV(135);
  const eyesNormal = () => eyesV(145);
  const eyesDown = () => eyesV(148);

  // 1260-1390: "In the Hall of the Mountain King"
  async function mountainKing(slow) {
    if (slow) { sid.setTempo(10); await play('V1T1U5X0'); }
    else { sid.setTempo(20); await play('V1T0U5X0'); }
    await eyesLeft(); await resetSounds();
    const P = 'Q O1 G A $B O2 C D O1 $B';
    const P1 = 'O2 H D Q $D O1 A O2 H $D Q C O1 $A 02 H C';
    await play(P); await play(P1); NF = 1; await eyesCenter(); await play(P);
    await play('O2 Q D G F D O1 $B O2 D W F');
    NF = 0; await flashEyes();
    await play(P); await play(P1); NF = 1; await eyesRight(); await play(P);
    await play('O2 Q D $E D C O1 $B A WG');
    await eyesCenter();
    NF = 0;
  }

  // 1410-1610: the spider drops down, the eyes look at it, and it climbs back
  // up, chirping. HD: it swaps frames and plays the theme's spider-move sound
  // (higher as it climbs, like the original's rising SOUND) at each step.
  async function spider() {
    await vol(3);
    const h = R(250) + 60;
    const a = show('spider', 'spider');
    a.x = mapX(a, h); a.y = mapY(a, 0);
    await cost(2 * T.MOVSPR);
    a.visible = true;
    await cost(2 * T.SPRITE);
    for (let y = 0; y <= 190; y += 5) {
      a.y = mapY(a, y);
      await cost(2 * T.MOVSPR); await delay(25); await cost(T.LOOP);
    }
    if (h < 190) await eyesLeft();
    else if (h > 225) await eyesRight();
    else await eyesCenter();
    await cost(1000);                                            // SLEEP 1
    track('spider');
    for (let y = 190; y >= 30; y -= 5) {
      a.y = mapY(a, y);
      await cost(2 * T.MOVSPR);
      playTheme('spider-move', (56000 - y * 100) / (56000 - 190 * 100));
      await cost(T.SOUND);
      a.frame = (y / 5) & 1;
      await cost(2 * T.SPRITE);
      await delay(155); await cost(T.LOOP);
    }
    a.visible = false;     // the C128 left it just off the top edge
    await eyesBackHome();
  }

  // 1630-1700: flash the pupils
  async function flashEyes() {
    if (NF) return;
    for (let x = 1; x <= 10; x++) {
      S.eyes.pupil = true;
      await cost(2 * T.SPRITE);
      await delay(10);
      S.eyes.pupil = false;
      await cost(2 * T.SPRITE + T.LOOP);
    }
    NF = 0;
  }

  // 1720-1800: random spooky chords for 13 seconds while the eyes wander
  async function randomMusic() {
    sched.resetTI(); await vol(3); const n = R(60000) + 1000; await resetSounds();
    const actions = [eyesLeft, eyesCenter, eyesRight, redBlink, eyesUp, eyesNormal, eyesDown];
    while (sched.tiSeconds() < 13) {
      for (let x = 1; x <= 3; x++) await sound(x, R(n) + 600, 100, 0, 0, 0);
      await actions[R(7) - 1]();
      await delay(200);
    }
    await eyesCenter();
  }

  // 1820-1990: Cheshire pumpkin - the pumpkin vanishes, leaving only the eyes
  async function cheshire() {
    const w = S.actor('witch');
    w.visible = false; await cost(T.SPRITE);
    S.pumpkinVisible = false; await cost(T.GRAPHIC);
    if (R(3) === 1) {
      // 1880-1980: roaming eyes, MOVSPR 1,d#3 and 2,d#3
      const d = (R(360) * Math.PI) / 180; sched.resetTI();
      const l = S.eyeCentre('left'), r = S.eyeCentre('right');
      S.eyes.free = { left: { x: l.x / S.W, y: l.y / S.H }, right: { x: r.x / S.W, y: r.y / S.H } };
      roam.vx = (Math.sin(d) * 3 * C128_PX_PER_S) / 320;
      roam.vy = (-Math.cos(d) * 3 * C128_PX_PER_S) / 200;
      await cost(2 * T.MOVSPR);
      while (sched.tiSeconds() < 6) {
        await sound(1, R(5000) + 1000, 100);
        await sound(2, R(5000) + 1000, 100);
        await sound(3, R(5000) + 1000, 100);
      }
      S.eyes.free = null;
      await cost(2 * T.MOVSPR);
      await setEyes(E.homeX, E.homeY);
      w.visible = true;
    } else {
      await shiftyEyes();
      await [eyesUp, eyesNormal, eyesDown][R(3) - 1]();
      w.visible = true;
    }
    await eyesNormal();
    S.pumpkinVisible = true; await cost(T.GRAPHIC);
  }

  // 2010-2190: thunder and lightning (HD: the theme's thunder sound)
  async function thunder() {
    await resetSounds();
    for (let x = 1; x <= 3; x++) {
      S.flash = [255, 255, 255]; await cost(2 * T.COLOR + T.GRAPHIC);
      await delay(1); await cost(T.FLASH_MIN);
      S.flash = null; await cost(2 * T.COLOR + T.GRAPHIC);
      await cost(T.FLASH_MIN / 2);
    }
    playTheme('thunder');
    await cost(2600);                  // as long as the original's crack, rumble and fade took
  }

  // 2210-2260: alarm
  async function alarm() {
    await resetSounds(); await vol(10);
    for (let x = 1; x <= 5; x++) {
      await sound(1, 30000, 50, 0, 10000, 400, 0);
      await sound(2, 26400, 50, 0, 10000, 0, 0);
    }
  }

  // 2280-2360: the ghost floats across, left or right, tinted a random colour
  // (never black), animating, with the theme's ghost sound; the eyes follow it.
  async function ghost() {
    await resetSounds(); await vol(5);
    const v = R(100) + 80;
    const toRight = R(2) === 2;
    const a = show('ghost', 'ghost', { animate: true });
    face(a, toRight ? 1 : -1);
    a.x = mapX(a, toRight ? 0 : 350); a.y = mapY(a, v);
    await cost(T.MOVSPR);
    a.tint = S.spriteSettings(a).tint ? colour(R(15) + 1) : null;
    a.visible = true;
    await cost(T.SPRITE);
    playTheme('ghost');
    await cost(3 * T.SOUND);
    track('ghost');
    if (toRight) {
      for (let x = 0; x <= 350; x++) { a.x = mapX(a, x); await cost(T.MOVSPR + T.LOOP); }
    } else {
      for (let x = 340; x >= 0; x--) { a.x = mapX(a, x); await cost(T.MOVSPR + T.LOOP); }
    }
    a.visible = false;
    await eyesBackHome();
  }

  // 2380-2440: shifty eyes
  async function shiftyEyes() {
    const n = R(3) + 1;
    for (let z = 1; z <= n; z++) {
      await eyesLeft(); await eyesCenter(); await eyesRight(); await eyesCenter();
    }
  }

  // 2460-2480: reset sounds
  async function resetSounds() {
    for (let x = 1; x <= 3; x++) await sound(x, 0, 0);
  }

  // 2500-2530: red blink
  async function redBlink() {
    S.eyes.red = true; await cost(2 * T.SPRITE);
    await delay(500);
    S.eyes.red = false; await cost(2 * T.SPRITE);
  }

  // ---- routines added in Extended ----

  /** Flash the pupils for `ms` (5 times a second). */
  async function flashPupils(ms) {
    const t0 = sched.vt;
    while (sched.vt - t0 < ms) {
      S.eyes.pupil = true; await cost(2 * T.SPRITE); await cost(100);
      S.eyes.pupil = false; await cost(2 * T.SPRITE); await cost(100);
    }
  }

  // Dizzy: the eyes spiral out over 5 turns, circle 5 more, snap back and flash.
  async function dizzy() {
    await eyesBackHome();
    const dir = R(2) === 1 ? 1 : -1;
    const SPIRAL_MS = 5000, TOTAL_MS = 10000, REV_MS = 1000;
    const t0 = sched.vt;
    for (let t = 0; t < TOTAL_MS; t = sched.vt - t0) {
      const k = Math.min(1, t / SPIRAL_MS);
      const a = dir * 2 * Math.PI * (t / REV_MS);
      const up = -Math.cos(a);
      const x = E.homeX + Math.round(k * (E.maxX - E.homeX) * Math.sin(a));
      const y = E.homeY + Math.round(k * (up < 0 ? (E.homeY - E.minY) : (E.maxY - E.homeY)) * up);
      await setEyes(x, y);
    }
    await setEyes(E.homeX, E.homeY);
    await flashPupils(1000);
  }

  // Cross-eyed: both eyes turn in over 3 s, go red for 2 s, red with flashing
  // pupils for 2 s, then yellow again and back to the centre over 1 s.
  async function crossEyed() {
    await eyesBackHome();
    const span = E.maxX - E.homeX;
    const glide = async (ms, from, to) => {
      const t0 = sched.vt;
      for (let t = 0; t < ms; t = sched.vt - t0) {
        const d = Math.round((from + (to - from) * (t / ms)) * span);
        await setEyes(E.homeX + d, E.homeY, E.homeX + OFF - d, E.homeY);
      }
      const d = Math.round(to * span);
      await setEyes(E.homeX + d, E.homeY, E.homeX + OFF - d, E.homeY);
    };
    await glide(3000, 0, 1);
    S.eyes.red = true; await cost(2 * T.SPRITE);
    await cost(2000);
    await flashPupils(2000);
    S.eyes.red = false; await cost(2 * T.SPRITE);
    await glide(1000, 1, 0);
  }

  // Watch Witch: the eyes follow the witch for 10-20 s (still while she's off screen).
  async function watchWitch() {
    const ms = 10000 + Math.floor(Math.random() * 10001);
    track('witch');
    const t0 = sched.vt;
    while (sched.vt - t0 < ms) await cost(100);
    await eyesBackHome();
  }

  /** Start a walker along the bottom of the screen, right to left or left to right (an even chance). */
  function startWalker(sheet, speed, c128Width) {
    const a = show('walker', sheet, { animate: true });
    const dir = R(2) === 1 ? -1 : 1;
    face(a, dir);
    const { hx, hy } = S.halfSize(a);
    a.x = dir > 0 ? -hx : 1 + hx;
    a.y = 1 - hy;
    a.vx = dir * speedX(a, speed, c128Width);
    a.visible = true;
    let seen = false;
    return {
      a,
      gone() {                                    // seen, and now off screen
        const v = inView(a);
        if (v) seen = true;
        return seen && !v;
      },
    };
  }
  function stopWalker(a) { a.vx = 0; a.visible = false; }

  // Black cat: walks either way along the bottom (C128 speed 2); the eyes follow it.
  async function blackCat() {
    const { a, gone } = startWalker('cat', 2, 48);
    await cost(2 * T.SPRITE);
    track('walker');
    const t0 = sched.vt;
    while (!gone() && sched.vt - t0 < 20000) await cost(50);
    stopWalker(a);
    await eyesBackHome();
  }

  // Mummy or Frankenstein's monster: walks either way at the witch's speed
  // while the eyes look around at half the speed of SHIFTY EYES.
  async function mummyOrMonster() {
    const { a, gone } = startWalker(R(2) === 1 ? 'mummy' : 'monster', 1, 24);
    await cost(2 * T.SPRITE);
    const LOOK_STEP_MS = 58;
    const t0 = sched.vt;
    let tx = E.homeX, ty = E.homeY, holdUntil = 0;
    while (!gone() && sched.vt - t0 < 30000) {
      const ex = eyeX(), ey = eyeY();
      if (ex === tx && ey === ty) {
        if (sched.vt >= holdUntil) {
          tx = E.minX + R(E.maxX - E.minX + 1) - 1;
          ty = E.minY + R(E.maxY - E.minY + 1) - 1;
          holdUntil = sched.vt + 300 + R(700);
        }
        await cost(LOOK_STEP_MS);
      } else {
        const t = sched.vt;
        await setEyes(ex + Math.sign(tx - ex), ey + Math.sign(ty - ey));
        await cost(Math.max(0, LOOK_STEP_MS - (sched.vt - t)));
        if (ex + Math.sign(tx - ex) === tx && ey + Math.sign(ty - ey) === ty) holdUntil = sched.vt + 300 + R(700);
      }
    }
    stopWalker(a);
    await eyesBackHome();
  }

  // Candy: 5-10 pieces fall from just above the top, each taking a different
  // time from 3 to 6 s, at random places in the middle 80% of the screen
  // (Extended drops five). HD: each starts at a random angle and spins at a
  // random 0-180 degrees a second (either way). Tinted candy (base) is a
  // different colour each; untinted candy is a different picture each, so
  // there are no more pieces than pictures (but always at least five).
  const CANDY_COLORS = [3, 8, 6, 15, 5, 9, 11, 14, 4, 2];  // red, yellow, green, light blue, purple, orange, pink, light green, cyan, white
  const CANDY_MIN = 5, CANDY_MAX = 10;
  async function candy() {
    const pics = S.theme ? S.theme.candyImages.length : 0;
    if (!pics) return;
    const tint = !!S.theme.sprites.candy.tint;
    const most = tint ? CANDY_MAX : Math.max(CANDY_MIN, Math.min(CANDY_MAX, pics));
    const n = CANDY_MIN - 1 + R(most - CANDY_MIN + 1);
    const times = shuffle([...Array(n).keys()].map((i) => 3 + (3 * i) / (n - 1)));
    const order = shuffle([...Array(pics).keys()]);
    const colours = shuffle([...CANDY_COLORS]);
    const pieces = times.map((s, i) => {
      const a = show('candy' + i, 'candy', { animate: true });
      a.candy = tint ? R(pics) - 1 : order[i % pics];
      a.tint = tint ? colour(colours[i]) : null;
      const { hx, hy } = S.halfSize(a);
      const lo = 0.1 + hx, hi = 0.9 - hx;
      a.x = hi > lo ? lo + Math.random() * (hi - lo) : 0.5;
      a.y = -hy;
      a.rotation = Math.random() * 360;
      a.spin = Math.random() * 180 * (Math.random() < 0.5 ? -1 : 1);
      a.vy = (1 + 2 * hy) / s;
      a.visible = true;
      return a;
    });
    await cost(n * T.SPRITE);
    while (pieces.some((a) => a.visible)) {
      for (const a of pieces) {
        if (a.visible && a.y - S.halfSize(a).hy >= 1) { a.visible = false; a.vy = 0; a.spin = 0; }
      }
      await cost(50);
    }
    for (let i = 0; i < pieces.length; i++) S.remove('candy' + i);
  }

  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // ---------------------------------------------------------------------------
  // Main program
  // ---------------------------------------------------------------------------
  const ROUTINES = [
    ['eyes left', eyesLeft], ['eyes center', eyesCenter], ['eyes right', eyesRight],
    ['Mountain King (slow)', () => mountainKing(true)],
    ['Mountain King', () => mountainKing(false)],
    ['spider', spider], ['flash eyes', flashEyes], ['random spooky music', randomMusic],
    ['Cheshire pumpkin', cheshire], ['thunder and lightning', thunder], ['alarm', alarm],
    ['ghost', ghost], ['shifty eyes', shiftyEyes], ['red blink', redBlink],
    ['eyes up', eyesUp], ['eyes normal', eyesNormal], ['eyes down', eyesDown],
    ['dizzy', dizzy], ['cross-eyed', crossEyed],
    ['black cat', blackCat], ['mummy or monster', mummyOrMonster], ['candy', candy],
    ['Watch Witch', watchWitch],
  ];

  // The opening runs each animation once: the original's order, then the newer ones.
  const OPENING = [
    ['shifty eyes', shiftyEyes], ['Mountain King', () => mountainKing(false)],
    ['spider', spider], ['flash eyes', flashEyes], ['random spooky music', randomMusic],
    ['Cheshire pumpkin', cheshire], ['thunder and lightning', thunder], ['alarm', alarm],
    ['eyes up', eyesUp], ['eyes down', eyesDown], ['eyes normal', eyesNormal],
    ['ghost', ghost], ['red blink', redBlink],
    ['dizzy', dizzy], ['cross-eyed', crossEyed],
    ['black cat', blackCat], ['mummy or monster', mummyOrMonster], ['candy', candy],
    ['Watch Witch', watchWitch],
  ];

  // The playlist dialog can turn off the routines that play music (H.options.noMusicRoutines).
  const MUSIC_ROUTINES = new Set(['Mountain King (slow)', 'Mountain King', 'random spooky music', 'alarm']);
  H.options = H.options || { noMusicRoutines: false };
  const allowed = ([name]) => !(H.options.noMusicRoutines && MUSIC_ROUTINES.has(name));
  H.MUSIC_ROUTINES = MUSIC_ROUTINES;
  H.ROUTINE_NAMES = ROUTINES.map(([n]) => n);

  /** Run the program. onRoutine(name) is called as each routine starts. */
  H.run = async function (onRoutine = () => {}) {
    setupStage();
    witch.wasVisible = inView(S.actor('witch'));
    flyWitch(1);                                                 // 640 MOVSPR5,90#1
    for (const hook of [witchStep, trackerStep, roamStep]) if (!S.stepHooks.includes(hook)) S.stepHooks.push(hook);
    // hd/index.html?routine=candy repeats just that routine (for trying out themes)
    const only = H.onlyRoutine && ROUTINES.find(([n]) => n.toLowerCase() === H.onlyRoutine.toLowerCase());
    if (only) {
      for (;;) { onRoutine(only[0]); await only[1](); await cost(1000); }
    }
    for (const routine of OPENING) {
      if (!allowed(routine)) continue;
      const [name, fn] = routine;
      onRoutine(name); await fn(); await cost(T.STMT);
    }
    for (;;) {
      const pool = H.options.noMusicRoutines ? ROUTINES.filter(allowed) : ROUTINES;
      const [name, fn] = pool[R(pool.length) - 1];
      onRoutine(name);
      await fn();
      await cost(T.STMT);
    }
  };
})(globalThis.H128 = globalThis.H128 || {});
