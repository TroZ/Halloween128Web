/**
 * Extended music: playlists built from the song list, the Custom Playlist in
 * storage, playing through a playlist with sound effects between songs, and
 * the option that turns off the music routines.
 */
import { assert, assertEquals } from "jsr:@std/assert@1";
import { EXTENDED, load, type H128 } from "./lib/load.ts";
import { runProgram } from "./lib/run.ts";

const MUSIC = [...EXTENDED, "shared/music/music.js"];

const SONGS = {
  songs: [
    "Loose Song.mp3",
    "Monster Mashup/cd1/a.mp3",
    "Monster Mashup/cd1/b.mp3",
    "Monster Mashup/cd2/c.mp3",
    "Other Album/d.mp3",
  ].map((path) => ({ path, title: path.replace(/^.*\//, ""), artist: "", album: "" })),
};
const SFX = { sounds: ["boo.wav", "laugh.wav", "sub/creak.wav"] };

/** In-memory localStorage. */
function memoryStorage(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init));
  return {
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => { data.set(k, String(v)); },
  };
}

/** Stand-in for the browser's Audio element: records what it was asked to play. */
class FakeAudio {
  static last: FakeAudio;
  src = "";
  muted = false;
  currentTime = 0;
  duration = 100;
  paused = true;
  preload = "";
  handlers: Record<string, Array<() => void>> = {};
  constructor() { FakeAudio.last = this; }
  addEventListener(kind: string, fn: () => void) { (this.handlers[kind] ||= []).push(fn); }
  fire(kind: string) { for (const fn of this.handlers[kind] || []) fn(); }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
}

function setup(storage = memoryStorage(), sfx = SFX): H128 {
  (globalThis as Record<string, unknown>).Audio = FakeAudio;
  const H = load(MUSIC);
  H.music.load(SONGS, sfx, storage);
  return H;
}

Deno.test("playlists: All Songs, an empty Custom Playlist, then every folder and parent folder", () => {
  const { music } = setup();
  assertEquals(music.lists.map((l: { name: string }) => l.name), [
    "All Songs", "Custom Playlist", "Monster Mashup", "Monster Mashup/cd1", "Monster Mashup/cd2", "Other Album",
  ]);
  const paths = (id: string) => music.list(id).paths;
  assertEquals(paths("all").length, 5);
  assertEquals(paths("custom"), []);
  assertEquals(paths("dir:Monster Mashup"), ["Monster Mashup/cd1/a.mp3", "Monster Mashup/cd1/b.mp3", "Monster Mashup/cd2/c.mp3"]);
  assertEquals(paths("dir:Monster Mashup/cd2"), ["Monster Mashup/cd2/c.mp3"]);
  assertEquals(music.activeId, "all");
});

Deno.test("a folder name that starts like another doesn't pick up its songs", () => {
  const { music } = load(MUSIC);
  music.load({ songs: [{ path: "Mash/a.mp3" }, { path: "Mashup/b.mp3" }] }, null, null);
  assertEquals(music.list("dir:Mash").paths, ["Mash/a.mp3"]);
});

Deno.test("only the Custom Playlist is saved; other edits last until reload", () => {
  const storage = memoryStorage();
  let H = setup(storage);
  H.music.setPlaylist(["Other Album/d.mp3"], "all");
  H.music.setPlaylist(["Other Album/d.mp3", "Loose Song.mp3", "Gone.mp3"], "custom");
  assertEquals(H.music.list("custom").paths, ["Other Album/d.mp3", "Loose Song.mp3"], "unknown songs are dropped");
  assertEquals([...storage.data.keys()].filter((k) => k.includes("custom")), [H.music.CUSTOM_KEY]);
  assert(!storage.getItem(H.music.CUSTOM_KEY)!.includes("Gone"));

  H = setup(storage);
  assertEquals(H.music.list("custom").paths, ["Other Album/d.mp3", "Loose Song.mp3"]);
  assertEquals(H.music.list("all").paths.length, 5, "All Songs is back to every song");
});

Deno.test("the saved Custom Playlist drops songs that are no longer in the folder", () => {
  const storage = memoryStorage({ "halloween128.extended.custom": JSON.stringify({ playlist: ["Removed.mp3", "Loose Song.mp3"] }) });
  const { music } = setup(storage);
  assertEquals(music.list("custom").paths, ["Loose Song.mp3"]);
});

Deno.test("songs play in order, wrapping, with a sound effect between them when that option is on", () => {
  const { music } = setup();
  music.select("dir:Monster Mashup");
  music.start();
  const a = () => FakeAudio.last;
  assertEquals(a().src, "../songs/Monster%20Mashup/cd1/a.mp3");
  a().fire("ended");
  assertEquals(a().src, "../songs/Monster%20Mashup/cd1/b.mp3", "no sound effects while the option is off");

  music.setOption("sfx", true);
  a().fire("ended");
  assert(a().src.startsWith("../sfx/"), a().src);
  assert(music.sfx);
  a().fire("ended");
  assertEquals(a().src, "../songs/Monster%20Mashup/cd2/c.mp3");
  a().fire("ended");
  a().fire("ended");
  assertEquals(a().src, "../songs/Monster%20Mashup/cd1/a.mp3", "wraps to the first song");
});

Deno.test("sound effect URLs keep sub-folders and a failed sound effect moves on to the next song", () => {
  const { music } = setup(memoryStorage(), { sounds: ["sub/creak #1.wav"] });
  music.setOption("sfx", true);
  music.start();
  FakeAudio.last.fire("ended");
  assertEquals(FakeAudio.last.src, "../sfx/sub/creak%20%231.wav");
  FakeAudio.last.fire("error");
  assert(!music.sfx);
  assertEquals(music.song.path, "Monster Mashup/cd1/a.mp3");
});

Deno.test("switching or editing the playlist keeps the song playing; the next song follows it in the new list", () => {
  const { music } = setup();
  music.start();                                   // All Songs: Loose Song.mp3
  music.skip();                                    // Monster Mashup/cd1/a.mp3
  const src = FakeAudio.last.src;
  music.select("dir:Monster Mashup/cd2");          // a.mp3 isn't in it
  assertEquals(FakeAudio.last.src, src, "not interrupted");
  FakeAudio.last.fire("ended");
  assertEquals(music.song.path, "Monster Mashup/cd2/c.mp3", "starts the new playlist from the top");

  music.select("all");
  assertEquals(music.index, 3, "found the current song in All Songs");
  music.setPlaylist(["Monster Mashup/cd2/c.mp3", "Loose Song.mp3"]);
  FakeAudio.last.fire("ended");
  assertEquals(music.song.path, "Loose Song.mp3");
});

Deno.test("an empty playlist plays nothing until songs are added", () => {
  const { music } = setup();
  music.select("custom");
  music.start();
  assert(!music.playing);
  music.setPlaylist(["Other Album/d.mp3"]);
  assert(music.playing);
  assertEquals(music.song.path, "Other Album/d.mp3");
});

Deno.test("options and the chosen playlist are remembered", () => {
  const storage = memoryStorage();
  let H = setup(storage);
  H.music.setOption("noMusicRoutines", true);
  H.music.setOption("sfx", true);
  H.music.select("dir:Other Album");
  assert(H.options.noMusicRoutines);
  H = setup(storage);
  assertEquals(H.music.options, { noMusicRoutines: true, sfx: true });
  assertEquals(H.music.activeId, "dir:Other Album");
  assert(H.options.noMusicRoutines);
});

Deno.test("with the option on, the music routines never run", async () => {
  const { steps } = await runProgram(EXTENDED, 7, 80, { setup: (H) => { H.options.noMusicRoutines = true; } });
  const names = steps.map((s) => s.name);
  const music = ["Mountain King (slow)", "Mountain King", "random spooky music", "alarm"];
  assertEquals(names.filter((n) => music.includes(n)), []);
  assert(names.includes("spider") && names.includes("Watch Witch"), "other routines still run");
});

Deno.test("with the option off, the music routines run as before", async () => {
  const { steps } = await runProgram(EXTENDED, 7, 10);
  const names = steps.map((s) => s.name);
  assert(names.includes("Mountain King") && names.includes("random spooky music"));
});
