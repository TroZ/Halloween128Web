/*
 * music.js - background music from your own songs (Extended and HD).
 *
 * The song list comes from songs/make-playlist.* (playlist.js / playlist.json)
 * and the sound effect list from sfx/sfx.js (sfx.json). From the song paths
 * it builds the playlists:
 *
 *   All Songs        every song, in file order
 *   Custom Playlist  starts empty; the only playlist kept in localStorage
 *   one per folder   named by its path under songs/ ("Monster Mashup/cd1"),
 *                    holding the songs in it and in its sub-folders, so
 *                    "Monster Mashup" plays cd1 and cd2.
 *
 * Every playlist can be edited; changes to all but the Custom Playlist last
 * until the page is reloaded. The playlist chosen in the dialog is the one
 * that plays. Songs play one after another (wrapping at the end), with a
 * random sound effect between them when that option is on.
 *
 * Editing or switching playlists never interrupts the song: the next song is
 * the one after the current song in the (new) playlist, or its first song.
 */
(function (H) {
  'use strict';

  const CUSTOM_KEY = 'halloween128.extended.custom';
  const OPTIONS_KEY = 'halloween128.extended.options';
  const SONG_DIR = '../songs/';
  const SFX_DIR = '../sfx/';
  const ALL = 'all';
  const CUSTOM = 'custom';

  /** URL of a file: each path segment encoded (names may contain #, ?, %, spaces...). */
  const fileUrl = (dir, path) => dir + path.split('/').map(encodeURIComponent).join('/');
  const cmp = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

  /** The playlists for a song list: All Songs, Custom Playlist, then each folder (sorted by name). */
  function buildPlaylists(songs) {
    const paths = songs.map((s) => s.path);
    const folders = new Set();
    for (const p of paths) {
      const parts = p.split('/').slice(0, -1);
      for (let i = 1; i <= parts.length; i++) folders.add(parts.slice(0, i).join('/'));
    }
    return [
      { id: ALL, name: 'All Songs', paths: paths.slice() },
      { id: CUSTOM, name: 'Custom Playlist', paths: [] },
      ...[...folders].sort(cmp).map((f) => ({
        id: 'dir:' + f, name: f, paths: paths.filter((p) => p.startsWith(f + '/')),
      })),
    ];
  }

  function readJson(storage, key) {
    try { return storage ? JSON.parse(storage.getItem(key)) : null; } catch (e) { return null; }
  }
  function writeJson(storage, key, value) {
    if (!storage) return;
    try { storage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full or disabled */ }
  }

  const music = {
    songs: [],              // [{path, title, artist, album}] from the song list
    byPath: new Map(),
    sounds: [],             // sound effect file names (relative to sfx/)
    lists: [],              // the playlists, [{id, name, paths}]
    activeId: ALL,          // the playlist that plays
    index: -1,              // index in the active playlist of the current (or last) song
    song: null,             // the current (or last) song
    sfx: null,              // the sound effect playing, or null
    playing: false,         // a song or sound effect is loaded and not finished
    started: false,         // the program has started (audio may play)
    paused: false,
    muted: false,
    options: { noMusicRoutines: false, sfx: false },
    audio: null,
    storage: null,
    listeners: [],
    failures: 0,
    lastSfx: -1,

    /** Load the song list ({songs}), the sound effect list ({sounds}), the Custom Playlist and the options. */
    load(data, sfxData, storage) {
      this.storage = storage || null;
      this.songs = (data && Array.isArray(data.songs) ? data.songs : [])
        .filter((s) => s && typeof s.path === 'string')
        .map((s) => ({ path: s.path, title: String(s.title || s.path), artist: String(s.artist || ''), album: String(s.album || '') }));
      this.byPath = new Map(this.songs.map((s) => [s.path, s]));
      this.sounds = (sfxData && Array.isArray(sfxData.sounds) ? sfxData.sounds : []).filter((s) => typeof s === 'string');
      this.lists = buildPlaylists(this.songs);

      const custom = readJson(storage, CUSTOM_KEY);
      if (custom && Array.isArray(custom.playlist)) {
        this.list(CUSTOM).paths = custom.playlist.filter((p) => this.byPath.has(p));   // songs since removed drop out
      }
      const opts = readJson(storage, OPTIONS_KEY) || {};
      this.options.noMusicRoutines = !!opts.noMusicRoutines;
      this.options.sfx = !!opts.sfx;
      this.activeId = this.list(opts.playlist) ? opts.playlist : ALL;
      H.options.noMusicRoutines = this.options.noMusicRoutines;
    },

    list(id) { return this.lists.find((l) => l.id === id) || null; },
    get active() { return this.list(this.activeId); },
    get playlist() { const l = this.active; return l ? l.paths : []; },
    hasSongs() { return this.songs.length > 0; },

    /** Songs not in the playlist, in file order. */
    available(id = this.activeId) {
      const l = this.list(id);
      const inList = new Set(l ? l.paths : []);
      return this.songs.filter((s) => !inList.has(s.path));
    },

    /** Choose the playlist that plays. */
    select(id) {
      if (!this.list(id) || id === this.activeId) return;
      this.activeId = id;
      this.reindex(-1);
      this.saveOptions();
      this.emit();
    },

    /** Replace a playlist's songs (from the playlist dialog). Only the Custom Playlist is saved. */
    setPlaylist(paths, id = this.activeId) {
      const l = this.list(id);
      if (!l) return;
      l.paths = paths.filter((p) => this.byPath.has(p));
      if (id === CUSTOM) writeJson(this.storage, CUSTOM_KEY, { playlist: l.paths });
      if (id === this.activeId) {
        this.reindex(Math.min(this.index, l.paths.length) - 1);
        if (this.started && !this.playing) this.playNext();     // the playlist was empty: start it
      }
      this.emit();
    },

    /** After a change to the active playlist: find the current song in it, or use the fallback. */
    reindex(fallback) {
      const i = this.song ? this.playlist.indexOf(this.song.path) : -1;
      this.index = i >= 0 ? i : Math.max(fallback, -1);
    },

    setOption(key, value) {
      this.options[key] = !!value;
      if (key === 'noMusicRoutines') H.options.noMusicRoutines = !!value;
      this.saveOptions();
      this.emit('options');
    },

    saveOptions() {
      writeJson(this.storage, OPTIONS_KEY, { ...this.options, playlist: this.activeId });
    },

    /** The program has started (after a click, so audio may play): play the first song. */
    start() {
      if (this.started) return;
      this.started = true;
      this.playNext();
    },

    /** Play the song after the current one in the active playlist (wrapping to the start). */
    playNext() {
      this.sfx = null;
      const list = this.playlist;
      if (!list.length) { this.stop(); return; }
      this.index = this.index + 1 < list.length ? this.index + 1 : 0;
      this.song = this.byPath.get(list[this.index]);
      this.play(fileUrl(SONG_DIR, this.song.path));
    },

    /** Play a random sound effect (not the same one twice in a row, when there are more). */
    playSfx() {
      let i = Math.floor(Math.random() * this.sounds.length);
      if (this.sounds.length > 1 && i === this.lastSfx) i = (i + 1) % this.sounds.length;
      this.lastSfx = i;
      this.sfx = this.sounds[i];
      this.play(fileUrl(SFX_DIR, this.sfx));
    },

    play(url) {
      if (!this.audio) this.makeAudio();
      this.playing = true;
      this.audio.src = url;
      this.audio.muted = this.muted;
      if (!this.paused) this.audio.play().catch(() => { /* reported by the error event */ });
      this.emit();
    },

    stop() {
      this.playing = false;
      this.sfx = null;
      if (this.audio) this.audio.pause();
      this.emit();
    },

    /** A song or sound effect ended: a sound effect between songs (when on), then the next song. */
    ended() {
      if (!this.sfx && this.options.sfx && this.sounds.length) this.playSfx();
      else this.playNext();
    },

    makeAudio() {
      const a = (this.audio = new Audio());
      a.preload = 'auto';
      a.addEventListener('ended', () => this.ended());
      a.addEventListener('playing', () => { if (!this.sfx) this.failures = 0; });
      a.addEventListener('timeupdate', () => this.emit('time'));
      a.addEventListener('loadedmetadata', () => this.emit('time'));
      a.addEventListener('error', () => {
        if (!this.playing) return;
        if (this.sfx) { console.warn('Cannot play sound effect', this.sfx); this.playNext(); return; }
        console.warn('Cannot play', this.song && this.song.path);
        this.failures++;
        if (this.failures >= this.playlist.length) { this.failures = 0; this.stop(); }   // nothing plays (missing files?)
        else this.playNext();
      });
    },

    /** Next button: on to the next song now (skipping any sound effect). */
    skip() {
      if (this.started) this.playNext();
    },

    setPaused(p) {
      this.paused = p;
      if (this.audio && this.playing) {
        if (p) this.audio.pause();
        else this.audio.play().catch(() => {});
      }
      this.emit();
    },

    setMuted(m) {
      this.muted = m;
      if (this.audio) this.audio.muted = m;
    },

    /** Position and length of the song or sound effect playing, in seconds (NaN when unknown). */
    time() {
      const a = this.audio;
      if (!a || !this.playing) return { pos: NaN, len: NaN };
      return { pos: a.currentTime, len: a.duration };
    },

    onChange(fn) { this.listeners.push(fn); },
    emit(kind = 'change') { for (const fn of this.listeners) fn(kind); },
  };

  music.buildPlaylists = buildPlaylists;
  music.fileUrl = fileUrl;
  music.CUSTOM_KEY = CUSTOM_KEY;
  music.OPTIONS_KEY = OPTIONS_KEY;
  H.options = H.options || { noMusicRoutines: false };
  H.music = music;
})(globalThis.H128 = globalThis.H128 || {});
