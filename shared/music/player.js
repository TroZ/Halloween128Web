/*
 * player.js - the music player bar, shared by Extended and HD (play/pause,
 * next, song time, title, Playlist button) and its keys: Space pause/play,
 * N next, P playlist. The page calls H.onStart() when the program starts (the
 * music starts with it) and H.onMuted(m) from its Mute button.
 */
(function (H) {
  'use strict';
  const { music } = H;

  const playBtn = document.getElementById('play');
  const nextBtn = document.getElementById('next');
  const timeEl = document.getElementById('time');
  const titleEl = document.getElementById('title');
  const listBtn = document.getElementById('playlist');
  const dialog = document.getElementById('playlist-dialog');
  const songsNote = document.querySelector('#start .songs');

  /** The song list from songs/playlist.js (or playlist.json when served over HTTP); the same for sfx. */
  async function loadList(global, url) {
    if (globalThis[global]) return globalThis[global];
    try {
      const r = await fetch(url, { cache: 'no-cache' });
      if (r.ok) return await r.json();
    } catch (e) { /* opened from disk without the .js list, or no list yet */ }
    return null;
  }

  const fmt = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '-:--');

  let lastTime = '';
  function showTime() {
    const t = music.playing ? music.time() : null;
    const text = t ? `${fmt(t.pos)} / ${fmt(t.len)}` : '';
    if (text !== lastTime) { timeEl.textContent = text; lastTime = text; }
  }

  function showTitle() {
    let text = '', tip = '';
    if (!music.hasSongs()) text = 'No songs: see songs/README.txt';
    else if (music.sfx) text = `Sound effect: ${music.sfx.replace(/^.*\//, '').replace(/\.[^.]+$/, '')}`;
    else if (music.playing && music.song) {
      const s = music.song;
      text = s.artist ? `${s.title} — ${s.artist}` : s.title;
      tip = [s.title, s.artist, s.album, s.path].filter(Boolean).join('\n');
    } else if (music.started && !music.playlist.length) text = `${music.active.name} is empty`;
    titleEl.textContent = text;
    titleEl.title = tip;
    showTime();
  }

  function setPaused(p) {
    if (!music.started) return;
    music.setPaused(p);
    playBtn.textContent = p ? '▶' : '❚❚';
    playBtn.title = p ? 'Play (Space)' : 'Pause (Space)';
    playBtn.setAttribute('aria-label', p ? 'Play' : 'Pause');
  }

  function next() {
    if (!music.started) return;
    if (music.paused) setPaused(false);
    music.skip();
  }

  music.onChange((kind) => { if (kind === 'time') showTime(); else showTitle(); });
  playBtn.addEventListener('click', () => setPaused(!music.paused));
  nextBtn.addEventListener('click', next);
  listBtn.addEventListener('click', () => H.playlistDialog.open());
  const exitFull = document.getElementById('exit-fullscreen');
  if (exitFull) exitFull.addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); });

  document.addEventListener('keydown', (e) => {
    if (dialog.open || e.ctrlKey || e.altKey || e.metaKey || !music.started) return;
    if (e.target.closest && e.target.closest('button, select, input') && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.key === ' ') { e.preventDefault(); if (music.hasSongs()) setPaused(!music.paused); }
    else if (e.key === 'n' || e.key === 'N') next();
    else if (e.key === 'p' || e.key === 'P') { if (!listBtn.disabled) H.playlistDialog.open(); }
  });

  const enable = () => { playBtn.disabled = nextBtn.disabled = !(music.started && music.hasSongs()); };

  // Hooks called by shared/ui/main.js
  H.onStart = () => {
    music.start();
    enable();
    showTitle();
  };
  H.onMuted = (m) => {
    music.setMuted(m);
    titleEl.classList.toggle('muted', m);
  };

  Promise.all([loadList('HALLOWEEN_PLAYLIST', '../songs/playlist.json'), loadList('HALLOWEEN_SFX', '../sfx/sfx.json')])
    .then(([songs, sfx]) => {
      music.load(songs, sfx, (() => { try { return localStorage; } catch (e) { return null; } })());
      listBtn.disabled = !music.hasSongs();
      if (!music.hasSongs()) listBtn.title = 'No song list: see songs/README.txt';
      if (songsNote) songsNote.textContent = music.hasSongs()
        ? `Playlist: ${music.active.name} (${music.playlist.length} songs)`
        : 'No song list found: only the C128 music plays (see songs/README.txt)';
      if (music.started && !music.playing) music.playNext();     // started before the lists loaded
      enable();
      showTitle();
    });
})(globalThis.H128);
