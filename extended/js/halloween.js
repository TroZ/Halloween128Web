/*
 * halloween.js (Extended) - HALOWEEN (Commodore 128 BASIC 7.0, public domain)
 * with new routines and effects in the same C128 style.
 *
 * Started as a copy of classic/js/halloween.js. Comments give the original
 * line numbers (see docs/HALOWEEN.bas). Fixes carried over from Classic are
 * marked "CLEANUP"; new behaviour is marked "EXTENDED".
 */
(function (H) {
  'use strict';
  const { vic, gfx, spr, sid, sched, fx } = H;

  // ---- Timing model: estimated cost (ms) of BASIC 7.0 statements at 1 MHz. Tune here. ----
  // Calibrated against VICE: the first estimates ran about twice as fast as the real machine.
  const T = {
    STMT: 4,        // simple assignment / IF / GOSUB
    LOOP: 2.2,      // one pass of an empty FOR D=...:NEXT D
    MOVSPR: 7,
    SPRITE: 7,
    COLOR: 4,
    GRAPHIC: 12,
    SOUND: 6,
    VOL: 3,
    FLASH_MIN: 40,  // CLEANUP: lightning flash held long enough to be seen on any display
  };
  H.timing = T;

  // ---- tiny helpers mirroring BASIC statements ----
  const cost = (ms) => sched.cost(ms);
  const delay = (n) => cost(n * T.LOOP);                       // FOR D=1 TO n:NEXT D
  const R = (x) => Math.floor(Math.random() * x) + 1;          // 550 DEF FN R(X)=INT(RND(1)*X)+1
  const movspr = (n, x, y) => { spr.movspr(n, x, y); return cost(T.MOVSPR); };
  const movsprA = (n, a, s) => { spr.movsprAngle(n, a, s); return cost(T.MOVSPR); };
  const sprite = (...a) => { spr.sprite(...a); return cost(T.SPRITE); };
  const color = (s, c) => { gfx.color(s, c); return cost(T.COLOR); };
  const graphic = (m, c) => { gfx.graphic(m, c); return cost(T.GRAPHIC); };
  const vol = (n) => { sid.setVolume(n); return cost(T.VOL); };
  const sound = async (...a) => { await sid.sound(...a); await cost(T.SOUND); };
  const play = async (s) => { await sid.play(s); await cost(T.STMT); };

  let NF = 0;          // "no flash" flag used by the Mountain King routine

  // ---------------------------------------------------------------------------
  // 100-510: draw the pumpkin.
  // CLEANUP: drawn instantly instead of slowly on screen.
  // ---------------------------------------------------------------------------
  function drawPumpkin() {
    gfx.graphic(1, 1); gfx.graphic(0);                          // 100
    gfx.color(0, 1);                                            // 110 background black
    gfx.color(1, 8);                                            // 120 foreground yellow
    gfx.color(2, 6);                                            // 130 multicolour 1 green
    gfx.color(3, 9);                                            // 140 multicolour 2 orange
    gfx.color(4, 1);                                            // 150 border black
    gfx.clearBitmap();                                          // 160 GRAPHIC3,1 (kept hidden)
    gfx.circle(3, 80, 115, 75, 80);                             // 170 pumpkin outline
    gfx.draw(3, 55, 90, 45, 105);                               // 200-220 left eye
    gfx.draw(3, 45, 105, 70, 115);
    gfx.draw(3, 70, 115, 55, 90);
    gfx.draw(3, 105, 90, 115, 105);                             // 240-260 right eye
    gfx.draw(3, 115, 105, 90, 115);
    gfx.draw(3, 90, 115, 105, 90);
    gfx.draw(3, 80, 110, 73, 130);                              // 290-310 nose
    gfx.draw(3, 73, 130, 87, 130);
    gfx.draw(3, 87, 130, 80, 110);
    gfx.circle(3, 80, 150, 40, 10);                             // 340 mouth
    gfx.paint(3, 80, 50);                                       // 360 fill pumpkin
    for (let x = 8; x <= 65; x += 13) gfx.circle(0, 80, 115, x, 80); // 390-410 bumps
    gfx.circle(0, 80, 30, 60, 30);                              // 440 top cutout
    gfx.circle(2, 105, 40, 30, 30, 270, 320);                   // 470-500 stem
    gfx.circle(2, 100, 35, 18, 18, 250, 330);
    gfx.circle(2, 80, 25, 15, 17, 170, 195);
    gfx.circle(2, 83, 35, 15, 18, 15, 30);
    gfx.paint(2, 80, 35);                                       // 510
  }

  /** 530-640: sprite set-up (synchronous, used for the first frame too). */
  function setupSprites() {
    // EXTENDED: stacking order, front to back. Pupils (3, 4) over the eye rings; the
    // spider, cat, monsters, ghost and candy (3, 4, 6, 7, 8) in front of the eye
    // rings (1, 2); the witch (5) at the back. Same as renumbering the sprites.
    vic.spriteOrder = [3, 4, 6, 7, 8, 1, 2, 5];
    spr.loadData();                                             // 530 GOSUB 2550
    gfx.color(0, 1); gfx.color(4, 1);                           // 560
    vic.graphicMode = 3;                                        // 570 SCNCLR0:GRAPHIC3,0
    spr.sprite(1, 1, 8, 1, 0, 0, 0); spr.sprite(2, 1, 8, 1, 0, 0, 0);    // 580 eye rings (behind bitmap)
    spr.sprite(3, 0, 11, 0, 0, 0, 0); spr.sprite(4, 0, 11, 0, 0, 0, 0);  // 590 pupils
    spr.movspr(1, 125, 145); spr.movspr(3, 125, 145);           // 600
    spr.movspr(2, 222, 145); spr.movspr(4, 222, 145);           // 610
    spr.sprite(5, 1, 5, 1, 0, 0);                               // 620 witch (behind bitmap)
    spr.movspr(5, 0, 70);                                       // 630
  }

  /** Static first frame shown before the user clicks RUN. */
  H.initScreen = function () {
    drawPumpkin();
    setupSprites();
  };

  // ---------------------------------------------------------------------------
  // Subroutines
  // ---------------------------------------------------------------------------

  // 1030-1120: move eyes left (115) / centre (125) / right (135)
  async function eyesH(x2) {
    const x1 = spr.rsppos(1, 0); await cost(T.STMT);            // 1060
    if (R(3) === 1) await flashEyes();                          // 1070
    const s = x1 > x2 ? -1 : 1;                                 // 1080
    for (let x3 = x1; s > 0 ? x3 <= x2 : x3 >= x2; x3 += s) {   // 1090
      await movspr(1, x3, 145); await movspr(3, x3, 145);       // 1100
      await movspr(2, x3 + 97, 145); await movspr(4, x3 + 97, 145); // 1110
      await cost(T.LOOP);                                       // 1120
    }
  }
  const eyesLeft = () => eyesH(115);                            // 1030
  const eyesCenter = () => eyesH(125);                          // 1040
  const eyesRight = () => eyesH(135);                           // 1050

  // 1150-1240: move eyes up (135) / centre (145) / down (148)
  async function eyesV(y2) {
    const x1 = spr.rsppos(1, 1); await cost(T.STMT);            // 1180
    if (R(3) === 1) await flashEyes();                          // 1190
    const s = x1 > y2 ? -1 : 1;                                 // 1200
    for (let x3 = x1; s > 0 ? x3 <= y2 : x3 >= y2; x3 += s) {   // 1210
      await movspr(1, 125, x3); await movspr(3, 125, x3);       // 1220
      await movspr(2, 125 + 97, x3); await movspr(4, 125 + 97, x3); // 1230
      await cost(T.LOOP);                                       // 1240
    }
  }
  const eyesUp = () => eyesV(135);                              // 1150
  const eyesNormal = () => eyesV(145);                          // 1160
  const eyesDown = () => eyesV(148);                            // 1170

  // 1260-1390: "In the Hall of the Mountain King"
  async function mountainKing(slow) {
    if (slow) { sid.setTempo(10); await play('V1T1U5X0'); }     // 1280 slow (accordion)
    else { sid.setTempo(20); await play('V1T0U5X0'); }          // 1300 faster (piano)
    await eyesLeft(); await resetSounds();                      // 1310
    const P = 'Q O1 G A $B O2 C D O1 $B';                       // 1320
    const P1 = 'O2 H D Q $D O1 A O2 H $D Q C O1 $A 02 H C';     // 1330 ("02" typo kept)
    await play(P); await play(P1); NF = 1; await eyesCenter(); await play(P); // 1340
    await play('O2 Q D G F D O1 $B O2 D W F');                  // 1350
    NF = 0; await flashEyes();                                  // 1360
    await play(P); await play(P1); NF = 1; await eyesRight(); await play(P); // 1370
    await play('O2 Q D $E D C O1 $B A WG');                     // 1380
    await eyesCenter();                                         // 1390
    NF = 0; // CLEANUP: the original leaves NF=1, which disabled FLASH EYES for good
  }

  // 1410-1610: spider drops down, eyes follow it, spider climbs back up chirping
  async function spider() {
    // EXTENDED: sprites 6-7 are shared with the cat and monsters, so reload the spider shapes
    spr.setData(6, spr.slot(6)); spr.setData(7, spr.slot(7));
    await vol(3); const h = R(250) + 60;                        // 1420
    await movspr(6, h, 0); await movspr(7, h, 0);               // 1430-1440
    await sprite(6, 1, 13, 0); await sprite(7, 0, 13, 0);       // 1450-1460
    for (let x = 0; x <= 190; x += 5) {                         // 1470
      await movspr(6, h, x); await movspr(7, h, x);             // 1480-1490
      await delay(25); await cost(T.LOOP);                      // 1500
    }
    if (h < 190) await eyesLeft();                              // 1510
    else if (h > 225) await eyesRight();                        // 1520
    else await eyesCenter();                                    // 1530
    await cost(1000);                                           // 1540 SLEEP 1
    fx.trackSprite(6);   // EXTENDED: the eyes follow the spider as it climbs
    for (let x = 190; x >= 30; x -= 5) {                        // 1550
      await movspr(6, h, x); await movspr(7, h, x);             // 1560-1570
      await sound(1, 56000 - x * 100, 1);                       // 1580
      if (x & 1) { await sprite(6, 1); await sprite(7, 0); }    // 1590 alternate frames
      else { await sprite(7, 1); await sprite(6, 0); }
      await delay(155); await cost(T.LOOP);                     // 1600
    }
    await eyesBackHome();                                       // 1610 (EXTENDED: glide back)
  }

  /** EXTENDED: glide the eyes back to the centre, then stop the tracker. */
  async function eyesBackHome() {
    fx.trackHome();
    for (let i = 0; i < 300 && !fx.eyesHome(); i++) await cost(T.STMT * 4);
    if (!fx.eyesHome()) fx.placeEyesHome();   // e.g. tab was hidden and the tracker stalled
    fx.stopTracking();
  }

  // 1630-1700: flash the pupils
  async function flashEyes() {
    if (NF) return;                                             // 1640
    for (let x = 1; x <= 10; x++) {                             // 1650
      await sprite(3, 1, 11, 0, 0, 0, 1);                       // 1660
      await sprite(4, 1, 11, 0, 0, 0, 1);                       // 1670
      await delay(10);                                          // 1680
      await sprite(3, 0); await sprite(4, 0);                   // 1690
      await cost(T.LOOP);
    }
    NF = 0;                                                     // 1700
  }

  // 1720-1800: random spooky chords for 13 seconds while the eyes wander
  async function randomMusic() {
    sched.resetTI(); await vol(3); const n = R(60000) + 1000; await resetSounds(); // 1730
    const actions = [eyesLeft, eyesCenter, eyesRight, redBlink, eyesUp, eyesNormal, eyesDown];
    while (sched.tiSeconds() < 13) {                            // 1740
      for (let x = 1; x <= 3; x++) await sound(x, R(n) + 600, 100, 0, 0, 0); // 1750-1770
      await actions[R(7) - 1]();                                // 1780
      await delay(200);                                         // 1790
    }
    await eyesCenter();                                         // 1800
  }

  // 1820-1990: Cheshire pumpkin - the pumpkin vanishes, leaving only the eyes
  async function cheshire() {
    await sprite(5, 0);                                         // 1830 witch off
    await graphic(0);                                           // 1840 text screen (blank)
    if (R(3) === 1) {                                           // 1850
      // 1880-1980: roaming eyes
      const d = R(360); sched.resetTI();                        // 1890
      while (sched.tiSeconds() < 6) {                           // 1900
        await movsprA(1, d, 3); await movsprA(2, d, 3);         // 1910
        await sound(1, R(5000) + 1000, 100);                    // 1920
        await sound(2, R(5000) + 1000, 100);                    // 1930
        await sound(3, R(5000) + 1000, 100);                    // 1940
      }
      await movsprA(1, 0, 0); await movsprA(2, 0, 0);           // 1960
      await movspr(1, 125, 145); await movspr(3, 125, 145);     // 1970
      await movspr(2, 125 + 97, 145); await movspr(4, 125 + 97, 145); // 1980
      await sprite(5, 1); // CLEANUP: original never turned the witch back on here
    } else {
      await shiftyEyes();                                       // 1860
      await [eyesUp, eyesNormal, eyesDown][R(3) - 1]();
      await sprite(5, 1);                                       // 1870
    }
    await eyesNormal(); await graphic(3);                       // 1990
  }

  // 2010-2190: thunder and lightning
  async function thunder() {
    await resetSounds();                                        // 2020
    for (let x = 1; x <= 3; x++) {
      await color(0, 2); await color(4, 2); await graphic(0);   // 2030 white flash
      await delay(1); await cost(T.FLASH_MIN);                  // 2040
      await color(0, 1); await color(4, 1); await graphic(3);   // 2050
      await cost(T.FLASH_MIN / 2);                              // CLEANUP: keep flashes distinct
    }
    await vol(15);                                              // 2070
    await sound(1, 25000, 5, 0, 0, 0, 3);                       // 2080 crack
    await sound(2, 10000, 5, 0, 0, 0, 3);                       // 2090
    await sound(3, 60000, 5, 0, 0, 0, 3);                       // 2100
    await vol(5);                                               // 2110
    await sound(1, 100, 100, 1, 20, 10, 3, 4000);               // 2120 rumble
    await sound(2, 110, 100, 2, 20, 90, 3, 4000);               // 2130
    await sound(3, 50, 100, 0, 0, 0, 3, 4000);                  // 2140
    await sound(1, 100, 100, 0, 0, 0, 3);                       // 2150
    for (let x = 5; x >= 0; x--) { await delay(60); await vol(x); } // 2160-2180 fade
  }

  // 2210-2260: alarm
  async function alarm() {
    await resetSounds(); await vol(10);                         // 2220
    for (let x = 1; x <= 5; x++) {                              // 2230
      await sound(1, 30000, 50, 0, 10000, 400, 0);              // 2240
      await sound(2, 26400, 50, 0, 10000, 0, 0);                // 2250
    }
  }

  // 2280-2360: ghost floats across the screen
  // EXTENDED: 50/50 right-to-left (original) or left-to-right (mirrored shape),
  // and the eyes follow the ghost from the moment it appears.
  const GHOST_LEFT = spr.slot(8);                  // original shape faces left
  const GHOST_RIGHT = spr.mirrorData(GHOST_LEFT);
  async function ghost() {
    await resetSounds(); await vol(5);                          // 2290
    const v = R(100) + 80;
    const toRight = R(2) === 2;
    spr.setData(8, toRight ? GHOST_RIGHT : GHOST_LEFT);
    await movspr(8, toRight ? 0 : 350, v);
    // 2300 SPRITE8,1,FN R(16) - CLEANUP: never pick black (1), which made the ghost invisible
    await sprite(8, 1, R(15) + 1);
    await sound(1, 5000, 270, 2, 1000, 240, 3, 100);            // 2310
    await sound(2, 1000, 270, 2, 900, 100, 2, 2600);            // 2320
    await sound(3, 10000, 270, 2, 9000, 240, 1, 100);           // 2330
    fx.trackSprite(8);
    if (toRight) {
      for (let x = 0; x <= 350; x++) { await movspr(8, x, v); await cost(T.LOOP); }
    } else {
      for (let x = 340; x >= 0; x--) {                          // 2340
        await movspr(8, x, v); await cost(T.LOOP);              // 2350-2360
      }
    }
    await eyesBackHome();
  }

  // 2380-2440: shifty eyes
  async function shiftyEyes() {
    const n = R(3) + 1;
    for (let z = 1; z <= n; z++) {                              // 2390
      await eyesLeft(); await eyesCenter(); await eyesRight(); await eyesCenter(); // 2400-2430
    }
  }

  // 2460-2480: reset sounds
  async function resetSounds() {
    for (let x = 1; x <= 3; x++) await sound(x, 0, 0);
  }

  // 2500-2530: red blink
  async function redBlink() {
    await sprite(1, 1, 3); await sprite(2, 1, 3);               // 2510
    await delay(500);                                           // 2520
    await sprite(1, 1, 8); await sprite(2, 1, 8);               // 2530
  }

  // ---------------------------------------------------------------------------
  // EXTENDED routines
  // ---------------------------------------------------------------------------
  const EYE = fx.EYES;            // x 115-135, y 135-148, home 125,145
  const RIGHT_EYE_OFFSET = 97;    // sprite 2 sits 97 pixels right of sprite 1

  /** Place both eyes (rings and pupils); the right eye may move independently. */
  async function setEyes(lx, ly, rx = lx + RIGHT_EYE_OFFSET, ry = ly) {
    await movspr(1, lx, ly); await movspr(3, lx, ly);
    await movspr(2, rx, ry); await movspr(4, rx, ry);
  }

  /** Blink the pupils in `color` for `ms` (5 times a second). */
  async function flashPupils(ms, color) {
    const t0 = sched.vt;
    while (sched.vt - t0 < ms) {
      await sprite(3, 1, color, 0, 0, 0, 1); await sprite(4, 1, color, 0, 0, 0, 1);
      await cost(100);
      await sprite(3, 0); await sprite(4, 0);
      await cost(100);
    }
  }

  // Dizzy: the eyes spiral out from the centre over 5 revolutions, circle 5 more
  // times at full size (1 revolution per second), snap back and flash red pupils.
  async function dizzy() {
    await eyesBackHome();
    const dir = R(2) === 1 ? 1 : -1;            // 1 clockwise, -1 anticlockwise
    const SPIRAL_MS = 5000, TOTAL_MS = 10000, REV_MS = 1000;
    const t0 = sched.vt;
    for (let t = 0; t < TOTAL_MS; t = sched.vt - t0) {
      const k = Math.min(1, t / SPIRAL_MS);     // radius grows over the first 5 revolutions
      const a = dir * 2 * Math.PI * (t / REV_MS);
      const up = -Math.cos(a);                  // angle 0 = 12 o'clock
      const x = EYE.homeX + Math.round(k * (EYE.maxX - EYE.homeX) * Math.sin(a));
      const y = EYE.homeY + Math.round(k * (up < 0 ? (EYE.homeY - EYE.minY) : (EYE.maxY - EYE.homeY)) * up);
      await setEyes(x, y);
    }
    await setEyes(EYE.homeX, EYE.homeY);        // snap to the centre
    await flashPupils(1000, 3);                 // red
  }

  // Cross-eyed: over 3 s both eyes turn toward the middle of the screen, the eyes
  // go red for 2 s, then red with flashing red pupils for 2 s, then turn yellow
  // again and drift back to the centre over 1 s.
  async function crossEyed() {
    await eyesBackHome();
    const span = EYE.maxX - EYE.homeX;          // 10 pixels toward the middle
    const glide = async (ms, from, to) => {
      const t0 = sched.vt;
      for (let t = 0; t < ms; t = sched.vt - t0) {
        const k = from + (to - from) * (t / ms);
        const d = Math.round(k * span);
        await setEyes(EYE.homeX + d, EYE.homeY, EYE.homeX + RIGHT_EYE_OFFSET - d, EYE.homeY);
      }
      const d = Math.round(to * span);
      await setEyes(EYE.homeX + d, EYE.homeY, EYE.homeX + RIGHT_EYE_OFFSET - d, EYE.homeY);
    };
    await glide(3000, 0, 1);
    await sprite(1, 1, 3); await sprite(2, 1, 3);   // red eyes
    await cost(2000);
    await flashPupils(2000, 3);
    await sprite(1, 1, 8); await sprite(2, 1, 8);   // yellow again
    await glide(1000, 1, 0);
  }

  // Watch Witch: the eyes follow the witch for a random 10-20 seconds (they hold
  // still while she is off screen), then glide back to the centre.
  async function watchWitch() {
    const ms = 10000 + Math.floor(Math.random() * 10001);
    fx.trackSprite(5);
    const t0 = sched.vt;
    while (sched.vt - t0 < ms) await cost(100);
    await eyesBackHome();
  }

  // ---- shapes from sprite-art.js ----
  const ART = H.SPRITE_ART;
  const CAT_FRAMES = ART.catWalk.map((f) => [spr.fromArt(f, 0), spr.fromArt(f, 24)]);
  // EXTENDED: mirrored copies for walking left to right (no hardware flip): the halves swap sides too
  const CAT_FRAMES_RIGHT = CAT_FRAMES.map(([a, b]) => [spr.mirrorData(b), spr.mirrorData(a)]);
  const walker = (name, top, legs, topColor, legColor) => ({
    name, topColor, legColor,
    top: spr.fromArt(top), legs: legs.map((f) => spr.fromArt(f)),
    topRight: spr.mirrorData(spr.fromArt(top)), legsRight: legs.map((f) => spr.mirrorData(spr.fromArt(f))),
  });
  const WALKERS = [
    walker('mummy', ART.mummyTop, ART.mummyLegs, 8, 8),                                // yellow
    walker("Frankenstein's monster", ART.monsterTop, ART.monsterLegs, 6, 10),          // green body, brown trousers
  ];
  const CANDY_SHAPES = [ART.lollipop, ART.roundCandy, ART.stickCandy].map((a) => spr.fromArt(a));
  const CANDY_COLORS = [3, 8, 6, 15, 5];               // red, yellow, green, (light) blue, purple
  const CANDY_SPRITES = [3, 4, 6, 7, 8];               // the eye rings (1, 2) and witch (5) keep theirs

  const GROUND_Y = 229;                                 // sprite y with its bottom row on the last screen line
  const OFF_RIGHT = 344;                                // sprite x just past the right edge
  const OFF_LEFT = 0;                                   // sprite x just past the left edge (24 px left of it)
  const OFF_LEFT_WIDE = 488;                            // 40 px left of it, through the PAL X wrap (for the cat's back half)

  /** True once a walker has been seen and both of its sprites have left the screen. */
  function makeExitWatch(a, b) {
    let seen = false;
    return () => {
      const vis = vic.spriteInWindow(vic.sprites[a]) || vic.spriteInWindow(vic.sprites[b]);
      if (vis) seen = true;
      return seen && !vis;
    };
  }

  /** Start two sprites walking together, left (dir -1) or right (1), in the same instant so they never drift apart. */
  function walk(a, b, speed, dir) {
    spr.movsprAngle(a, dir > 0 ? 90 : 270, speed);
    spr.movsprAngle(b, dir > 0 ? 90 : 270, speed);
  }

  function stopWalkers(a, b) {
    spr.movsprAngle(a, 0, 0); spr.movsprAngle(b, 0, 0);
    spr.sprite(a, 0); spr.sprite(b, 0);
  }

  // Black cat: a dark grey cat (two sprites wide) walks along the bottom of the
  // screen, right to left or (EXTENDED: half the time) left to right, faster
  // than the witch but slower than the ghost. The eyes follow it.
  async function blackCat() {
    const CAT_SPEED = 2;                                // MOVSPR speed: 1 pixel per jiffy
    const FRAME_MS = 130;                               // walk-cycle frame every ~8 pixels
    const dir = R(2) === 1 ? -1 : 1;
    const frames = dir > 0 ? CAT_FRAMES_RIGHT : CAT_FRAMES;
    const setFrame = (f) => { spr.setData(6, frames[f][0]); spr.setData(7, frames[f][1]); };
    setFrame(0);
    await sprite(6, 0, 12, 0, 0, 0, 0); await sprite(7, 0, 12, 0, 0, 0, 0);   // dark grey, in front
    const x0 = dir > 0 ? OFF_LEFT_WIDE : OFF_RIGHT;
    spr.movspr(6, x0, GROUND_Y); spr.movspr(7, x0 + 24, GROUND_Y);
    await sprite(6, 1); await sprite(7, 1);
    fx.trackSprite(6, 24);                              // look at the middle of the cat
    walk(6, 7, CAT_SPEED, dir);
    const gone = makeExitWatch(6, 7);
    const t0 = sched.vt;
    for (let f = 0; !gone() && sched.vt - t0 < 20000; f = (f + 1) % 4) {
      setFrame(f);
      await cost(FRAME_MS);
    }
    stopWalkers(6, 7);
    await eyesBackHome();
  }

  // Mummy or Frankenstein's monster (picked at random): two sprites tall, walks
  // along the bottom, right to left or (EXTENDED: half the time) left to right,
  // at the witch's speed while the eyes look around at half the speed of
  // SHIFTY EYES.
  async function mummyOrMonster() {
    const m = WALKERS[R(2) - 1];
    const dir = R(2) === 1 ? -1 : 1;
    const top = dir > 0 ? m.topRight : m.top, legs = dir > 0 ? m.legsRight : m.legs;
    const WALK_SPEED = 1;                               // same as the witch
    const FRAME_MS = 270;                               // leg frame every ~8 pixels
    const LOOK_STEP_MS = 58;                            // one eye pixel per 58 ms (half of shifty eyes)
    spr.setData(6, top); spr.setData(7, legs[0]);
    await sprite(6, 0, m.topColor, 0, 0, 0, 0); await sprite(7, 0, m.legColor, 0, 0, 0, 0);
    const x0 = dir > 0 ? OFF_LEFT : OFF_RIGHT;
    spr.movspr(6, x0, GROUND_Y - 21); spr.movspr(7, x0, GROUND_Y);
    await sprite(6, 1); await sprite(7, 1);
    walk(6, 7, WALK_SPEED, dir);
    const gone = makeExitWatch(6, 7);
    const t0 = sched.vt;
    let frame = 0, nextFrame = sched.vt + FRAME_MS;
    let tx = EYE.homeX, ty = EYE.homeY, holdUntil = 0;
    while (!gone() && sched.vt - t0 < 30000) {
      if (sched.vt >= nextFrame) {
        frame = (frame + 1) % 4;
        spr.setData(7, legs[frame]);
        nextFrame += FRAME_MS;
      }
      const ex = spr.rsppos(1, 0), ey = spr.rsppos(1, 1);
      if (ex === tx && ey === ty) {
        if (sched.vt >= holdUntil) {                    // pick somewhere new to look
          tx = EYE.minX + R(EYE.maxX - EYE.minX + 1) - 1;
          ty = EYE.minY + R(EYE.maxY - EYE.minY + 1) - 1;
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
    stopWalkers(6, 7);
    await eyesBackHome();
  }

  // Candy: five pieces (one of each colour, random shapes) fall from just above
  // the top of the screen, each taking a different 3-6 s to fall, at random x
  // positions within the middle 80% of the screen.
  async function candy() {
    const DISP_TOP = 50, DISP_BOTTOM = 250;             // sprite y range of the display window
    const startY = DISP_TOP - 21;                       // just above the top edge
    const fall = DISP_BOTTOM - startY;
    const times = [3, 3.75, 4.5, 5.25, 6];              // five different fall times (s)
    for (let i = times.length - 1; i > 0; i--) {        // shuffle which candy gets which
      const j = Math.floor(Math.random() * (i + 1));
      [times[i], times[j]] = [times[j], times[i]];
    }
    const minX = 24 + 32, maxX = 24 + 288 - 24;         // keep the whole piece inside the middle 80%
    const pieces = CANDY_SPRITES.map((n, i) => ({
      n, ms: times[i] * 1000, x: minX + Math.floor(Math.random() * (maxX - minX + 1)), done: false,
    }));
    for (const p of pieces) {
      spr.setData(p.n, CANDY_SHAPES[R(3) - 1]);
      spr.movspr(p.n, p.x, startY);
      await sprite(p.n, 1, CANDY_COLORS[pieces.indexOf(p)], 0, 0, 0, 0);
    }
    const t0 = sched.vt;
    while (pieces.some((p) => !p.done)) {
      const t = sched.vt - t0;
      for (const p of pieces) {
        if (p.done) continue;
        const y = startY + (fall * t) / p.ms;
        if (y >= DISP_BOTTOM) { p.done = true; await sprite(p.n, 0); }
        else await movspr(p.n, p.x, Math.round(y));
      }
      await cost(T.STMT);
    }
    // give the pupils back their shape, settings and place on the eye rings
    spr.setData(3, spr.slot(3)); spr.setData(4, spr.slot(4));
    spr.sprite(3, 0, 11, 0, 0, 0, 0); spr.sprite(4, 0, 11, 0, 0, 0, 0);
    spr.movspr(3, spr.rsppos(1, 0), spr.rsppos(1, 1));
    spr.movspr(4, spr.rsppos(2, 0), spr.rsppos(2, 1));
  }

  // ---------------------------------------------------------------------------
  // Main program
  // ---------------------------------------------------------------------------
  const ROUTINES = [
    ['eyes left', eyesLeft], ['eyes center', eyesCenter], ['eyes right', eyesRight],      // 830-850
    ['Mountain King (slow)', () => mountainKing(true)],                                   // 860
    ['Mountain King', () => mountainKing(false)],                                         // 870
    ['spider', spider], ['flash eyes', flashEyes], ['random spooky music', randomMusic],  // 880-900
    ['Cheshire pumpkin', cheshire], ['thunder and lightning', thunder], ['alarm', alarm], // 910-930
    ['ghost', ghost], ['shifty eyes', shiftyEyes], ['red blink', redBlink],               // 940-960
    ['eyes up', eyesUp], ['eyes normal', eyesNormal], ['eyes down', eyesDown],            // 970-990
    ['dizzy', dizzy], ['cross-eyed', crossEyed],                                          // EXTENDED
    ['black cat', blackCat], ['mummy or monster', mummyOrMonster], ['candy', candy],
    ['Watch Witch', watchWitch],
  ];

  // 660-790: the opening sequence runs each animation once, in the original order,
  // followed by the EXTENDED routines.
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

  // EXTENDED: the playlist dialog can turn off the routines that play music
  // (H.options.noMusicRoutines), so they don't clash with your own songs.
  const MUSIC_ROUTINES = new Set(['Mountain King (slow)', 'Mountain King', 'random spooky music', 'alarm']);
  H.options = H.options || { noMusicRoutines: false };
  const allowed = ([name]) => !(H.options.noMusicRoutines && MUSIC_ROUTINES.has(name));
  H.MUSIC_ROUTINES = MUSIC_ROUTINES;

  /** Run the program. onRoutine(name) is called as each routine starts (for the status line). */
  H.run = async function (onRoutine = () => {}) {
    setupSprites();
    fx.startWitch();      // 640 MOVSPR5,90#1 - EXTENDED: witch may pause or fly back left
    for (const routine of OPENING) {
      if (!allowed(routine)) continue;
      const [name, fn] = routine;
      onRoutine(name); await fn(); await cost(T.STMT);
    }
    for (;;) {                                                  // 810-990
      const pool = H.options.noMusicRoutines ? ROUTINES.filter(allowed) : ROUTINES;
      const [name, fn] = pool[R(pool.length) - 1];
      onRoutine(name);
      await fn();
      await cost(T.STMT);
    }
  };
})(globalThis.H128 = globalThis.H128 || {});
