/*
 * sounds.js - HD: plays the theme's sounds (spider-move, ghost, thunder).
 *
 * <audio> elements rather than Web Audio, because pages opened from disk can't
 * fetch files. A theme may have several ghost or thunder sounds; one is picked
 * at random. The spider's sound can be played faster (and so higher).
 */
(function (H) {
  'use strict';

  const sounds = {
    urls: {},           // kind -> [url, ...] (from the loaded theme)
    muted: false,
    playing: new Set(),

    setTheme(theme) { this.urls = (theme && theme.soundUrls) || {}; },

    /** Play a sound of this kind; rate > 1 is faster and higher. Returns the audio element (or null). */
    play(kind, rate = 1) {
      const list = this.urls[kind] || [];
      if (!list.length) return null;
      const a = new Audio(list[Math.floor(Math.random() * list.length)]);
      a.preservesPitch = false;
      a.mozPreservesPitch = false;
      a.webkitPreservesPitch = false;
      a.playbackRate = rate;
      a.muted = this.muted;
      this.playing.add(a);
      const done = () => this.playing.delete(a);
      a.addEventListener('ended', done);
      a.addEventListener('error', done);
      a.play().catch(done);
      return a;
    },

    setMuted(m) {
      this.muted = m;
      for (const a of this.playing) a.muted = m;
    },

    stopAll() {
      for (const a of this.playing) a.pause();
      this.playing.clear();
    },
  };

  H.sounds = sounds;
})(globalThis.H128 = globalThis.H128 || {});
