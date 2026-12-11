/*
 * main.js - HD page: theme choice, the full-window canvas and its render loop,
 * start, mute and fullscreen. (The music player is shared/music/player.js.)
 */
(function (H) {
  'use strict';
  const { stage, themes, sid, sched } = H;

  const canvas = document.getElementById('screen');
  const ctx = canvas.getContext('2d');
  const view = document.getElementById('view');
  const overlay = document.getElementById('start');
  const status = document.getElementById('status');
  const themeSel = document.getElementById('theme');
  const muteBtn = document.getElementById('mute');
  const fullBtn = document.getElementById('fullscreen');
  const app = document.getElementById('app');
  const THEME_KEY = 'halloween128.hd.theme';

  const storage = (() => { try { return localStorage; } catch (e) { return null; } })();

  // ---- canvas size: device pixels of the view ----
  function fit() {
    const r = view.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    stage.resize(canvas.width, canvas.height);
  }
  new ResizeObserver(fit).observe(view);
  fit();

  // ---- render loop: motion 60 times a second, animation on the theme's clock ----
  const STEP = 1 / 60;
  let last = 0, motionAcc = 0, animAcc = 0, running = false;
  function frame(now) {
    if (!last) last = now;
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0;                       // after a hidden tab, don't race to catch up
    if (running) {
      motionAcc += dt;
      for (let n = 0; motionAcc >= STEP && n < 15; n++) { stage.step(STEP); motionAcc -= STEP; }
      const tick = 1 / ((stage.theme && stage.theme.frameRate) || 30);
      animAcc += dt;
      for (let n = 0; animAcc >= tick && n < 15; n++) { stage.animTick(); animAcc -= tick; }
    }
    themes.animate(stage.theme, now);           // animated GIFs, on their own timing
    H.render(ctx);
    requestAnimationFrame(frame);
  }

  // ---- themes ----
  async function useTheme(folder) {
    const t = await themes.load(folder);
    stage.setTheme(t);
    H.sounds.setTheme(t);
    themeSel.value = t.folder;
    if (storage) { try { storage.setItem(THEME_KEY, t.folder); } catch (e) { /* no storage */ } }
  }

  async function initThemes() {
    const list = await themes.init();
    themeSel.replaceChildren(...list.map((t) => {
      const o = document.createElement('option');
      o.value = t.folder;
      o.textContent = t.folder === 'base' ? 'Base (C128)' : (t.settings && t.settings.name) || t.folder;
      return o;
    }));
    let saved = null;
    try { saved = storage && storage.getItem(THEME_KEY); } catch (e) { /* no storage */ }
    await useTheme(list.some((t) => t.folder === saved) ? saved : 'base');
  }
  themeSel.addEventListener('change', () => { useTheme(themeSel.value); themeSel.blur(); });
  document.getElementById('configure').addEventListener('click', () => H.configure.open());

  // ---- start ----
  let started = false;
  function start() {
    if (started) return;
    started = true;
    overlay.hidden = true;
    sid.init();
    sched.start();
    running = true;
    if (H.onStart) H.onStart();                  // the music player
    H.run((name) => { status.textContent = name; }).catch((e) => {
      console.error(e);
      status.textContent = 'error: ' + e.message;
    });
  }
  overlay.addEventListener('click', start);
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(); } });

  // ---- mute and fullscreen ----
  function setMuted(m) {
    sid.setMuted(m);
    if (H.sounds) H.sounds.setMuted(m);
    if (H.onMuted) H.onMuted(m);
    muteBtn.textContent = m ? 'Unmute' : 'Mute';
    muteBtn.setAttribute('aria-pressed', String(m));
  }
  muteBtn.addEventListener('click', () => setMuted(!sid.muted));

  fullBtn.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (app.requestFullscreen) app.requestFullscreen();
  });
  document.addEventListener('fullscreenchange', () => {
    fullBtn.textContent = document.fullscreenElement ? 'Exit Fullscreen' : 'Fullscreen';
  });

  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.target.closest && e.target.closest('select, input')) return;
    if (!started && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); start(); }
    else if (e.key === 'm' || e.key === 'M') setMuted(!sid.muted);
    else if (e.key === 'f' || e.key === 'F') fullBtn.click();
    else if (e.key === 'c' || e.key === 'C') H.configure.open();
  });

  // ?routine=name repeats just that routine
  H.onlyRoutine = new URLSearchParams(location.search).get('routine');

  // ---- go ----
  H.initScreen();
  requestAnimationFrame(frame);
  initThemes().catch((e) => { console.error(e); status.textContent = 'error: ' + e.message; });
})(globalThis.H128);
