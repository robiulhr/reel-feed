import { type CatId, catLabel, LEGACY, type Lang, normCats } from "./categories";
import { adLabel, isAd, normAdFix } from "./adtype";
import { normRefFix, type RefFix } from "./animref";
import { applyPlaylistOp, mergePlaylists, normPlaylists, type Playlist, type PlaylistOp } from "./playlistdata";
import { applyTopicOp, mergeTopics, normTopics, type Topic, type TopicOp } from "./topicdata";
import type { Tab, Win } from "./types";

/** The part of your data that syncs across devices (saved in the private GitHub repo). */
export interface Shared {
  saved: string[]; // shortIds, newest first
  hidden: string[]; // channel handles
  seen: Record<string, number>; // shortId -> order shown (bigger = later)
  bad: string[]; // shortIds that refused to play (embedding disabled)
  affCh: Record<string, number>; // learned liking per channel
  affCat: Record<string, number>; // learned liking per category
  apiLog: ApiUse[]; // YouTube API units spent by channel lookups (newest first)
  hist: HistItem[]; // watch history, newest first
  catFix: Record<string, CatId[]>; // your category fixes per Short (main first) — they always win
  adFix: Record<string, string>; // your ad-type fixes per Famous Brand Ads video (adtype.ts) — they always win
  refFix: RefFix; // your ✓ / ✗ per Animated Video References video (animref.ts) — they always win
  lists: ChList[]; // your channel lists (Competitors, Inspiration…), each with its own feed and Saved view
  manual: ManualVideo[]; // Facebook videos you added by link, newest first (the Added page)
  fbPages: FbPage[]; // the Facebook pages those videos come from
  notes: Record<string, Note>; // your notes, one per video (any Short or Facebook video), by its feed id
  activity: ActivityEntry[]; // what happened to your data (newest first), from all your devices
  topics: Topic[]; // subjects you're researching: pinned videos, notes, links (see topicdata.ts)
  playlists: Playlist[]; // videos in an order you decide, played one after another (see playlistdata.ts)
}

/** One line of the activity log: something that happened to your data, from any device. */
export type ActivityKind = "video" | "note" | "save" | "channel" | "list" | "category" | "backup" | "topic" | "playlist";
export interface ActivityEntry {
  i: string; // unique id, so the same entry is never added twice
  at: number; // unix seconds
  d: "phone" | "computer"; // the device it happened on
  k: ActivityKind;
  v?: string; // what it's about: a video's feed id, a channel handle, a list id, a page key
  ids?: string[]; // a batch (e.g. "Added 60 videos at once"): the feed ids of the videos in it
  x: string; // what happened, in words
}
export const MAX_ACTIVITY = 1500;
const KINDS: ActivityKind[] = ["video", "note", "save", "channel", "list", "category", "backup", "topic", "playlist"];
export function normActivity(x: unknown): ActivityEntry[] {
  if (!Array.isArray(x)) return [];
  const seen = new Set<string>();
  const out: ActivityEntry[] = [];
  for (const e of x) {
    if (!e || typeof e.i !== "string" || !e.i || seen.has(e.i) || typeof e.x !== "string" || !KINDS.includes(e.k)) continue;
    seen.add(e.i);
    out.push({
      i: e.i.slice(0, 40),
      at: Number(e.at) || 0,
      d: e.d === "phone" ? "phone" : "computer",
      k: e.k,
      x: e.x.slice(0, 400),
      ...(typeof e.v === "string" ? { v: e.v.slice(0, 80) } : {}),
      ...(Array.isArray(e.ids) && e.ids.length
        ? {
            ids: e.ids
              .filter((x: unknown) => typeof x === "string")
              .map((x: string) => x.slice(0, 40))
              .slice(0, 100),
          }
        : {}),
    });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, MAX_ACTIVITY);
}

/** Your note on one video. */
export interface Note {
  x: string; // the text
  at: number; // last changed (unix seconds); the newer one wins when two devices both changed it
  ti: string; // the video's title when you wrote it (so the Notes page works even if the video leaves the library)
}
export const MAX_NOTE = 5000; // characters in one note
const MAX_NOTES = 5000;
/** Cleans notes from any source (a file, a backup). Empty ones are dropped. */
export function normNotes(x: unknown): Record<string, Note> {
  const out: Record<string, Note> = {};
  if (!x || typeof x !== "object" || Array.isArray(x)) return out;
  const rows = Object.entries(x as Record<string, any>)
    .filter(([id, n]) => id.length > 0 && id.length <= 40 && n && typeof n.x === "string" && n.x.trim())
    .map(([id, n]) => [id, { x: n.x.slice(0, MAX_NOTE), at: Number(n.at) || 0, ti: String(n.ti ?? "").slice(0, 200) }] as [string, Note])
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MAX_NOTES);
  for (const [id, n] of rows) out[id] = n;
  return out;
}
/** Moves the note field of added Facebook videos (the old place for notes) into the notes. Safe to repeat. */
export function adoptManualNotes(s: Pick<Shared, "manual" | "notes">) {
  for (const m of s.manual) {
    const text = (m.note ?? "").trim();
    if (!text) continue;
    const id = fbShortId(m.id);
    if (!s.notes[id]) s.notes[id] = { x: text.slice(0, MAX_NOTE), at: m.at, ti: m.t };
    m.note = "";
  }
}

/** A Facebook video you added by pasting its link. Plays in the feed like a Short (id "fb" + its number). */
export interface ManualVideo {
  id: string; // Facebook's video number
  url: string; // the video's Facebook address
  t: string; // title ("" = none)
  note: string; // (old place for the note — now in `notes`; kept empty)
  by: string; // who made it: a page key ("fb:…"), "" = not set
  cats: CatId[]; // main first
  lists: string[]; // channel lists this one video is in (its page's lists count too)
  lg: Lang;
  at: number; // added (unix seconds)
  v: number; // views when added
  l: number; // reactions when added
}
/** A Facebook page your added videos come from. Linked to one of your YouTube channels (`ch`) or on its own. */
export interface FbPage {
  key: string; // "fb:" + its Facebook address ("fb:mahedi.pro.bd") or name
  name: string;
  url: string; // its Facebook address, "" = unknown
  ch: string; // a YouTube channel's handle it belongs to, "" = none
}
export const MAX_MANUAL = 6000; // (was 3000: a full list quietly refused new videos)
/** The feed's id for an added Facebook video. */
export const fbShortId = (id: string) => `fb${id}`;
export const isFbId = (id: string) => /^fb\d{6,25}$/.test(id);
/** Cleans added videos from any source (a file, an old backup). */
export function normManual(x: unknown): ManualVideo[] {
  if (!Array.isArray(x)) return [];
  const out: ManualVideo[] = [];
  for (const m of x) {
    if (!m || typeof m.id !== "string" || !/^\d{6,25}$/.test(m.id) || typeof m.url !== "string" || out.some((o) => o.id === m.id)) continue;
    out.push({
      id: m.id,
      url: m.url,
      t: String(m.t ?? "").slice(0, 300),
      note: String(m.note ?? "").slice(0, 2000),
      by: String(m.by ?? ""),
      cats: normCats(m.cats),
      lists: Array.isArray(m.lists) ? m.lists.filter((l: unknown) => typeof l === "string") : [],
      lg: ["bn", "en", "hi"].includes(m.lg) ? m.lg : "en",
      at: Number(m.at) || 0,
      v: Number(m.v) || 0,
      l: Number(m.l) || 0,
    });
  }
  return out.slice(0, MAX_MANUAL);
}
export function normPages(x: unknown): FbPage[] {
  if (!Array.isArray(x)) return [];
  const out: FbPage[] = [];
  for (const p of x)
    if (p && typeof p.key === "string" && p.key.startsWith("fb:") && !out.some((o) => o.key === p.key))
      out.push({
        key: p.key,
        name: String(p.name ?? "").slice(0, 120) || p.key.slice(3),
        url: String(p.url ?? ""),
        ch: String(p.ch ?? ""),
      });
  return out;
}

/** A list of channels you keep an eye on together, e.g. direct competitors. Channels can be in several. */
export interface ChList {
  id: string;
  name: string;
  icon: string;
  ch: string[]; // channel handles ("@x"), in the order added
}
/** The lists everyone starts with (rename or delete them freely). */
export const defaultLists = (): ChList[] => [
  { id: "comp", name: "Competitors", icon: "🎯", ch: [] },
  { id: "insp", name: "Inspiration", icon: "✨", ch: [] },
  { id: "adsup", name: "Ads updates", icon: "📢", ch: [] },
  { id: "aiup", name: "AI updates", icon: "🤖", ch: [] },
];
const MAX_LISTS = 20;
const sameH = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** Cleans lists from any source (a file, an old backup). */
export function normLists(x: unknown): ChList[] {
  if (!Array.isArray(x)) return defaultLists();
  const out: ChList[] = [];
  for (const l of x) {
    if (!l || typeof l.id !== "string" || !l.id || out.some((o) => o.id === l.id)) continue;
    const ch: string[] = [];
    for (const h of Array.isArray(l.ch) ? l.ch : []) if (typeof h === "string" && h && !ch.some((c) => sameH(c, h))) ch.push(h);
    out.push({ id: l.id, name: String(l.name ?? "").slice(0, 40) || "List", icon: String(l.icon ?? "📋").slice(0, 8) || "📋", ch });
  }
  return out.slice(0, MAX_LISTS);
}
/** Is this channel in the list? */
export const inChList = (l: ChList, h: string) => l.ch.some((c) => sameH(c, h));

/** One watched Short. `x` keeps title/channel for Shorts that aren't in your library (searches, previews). */
export interface HistItem {
  id: string;
  at: number;
  f: number;
  x?: { t: string; n: string; h: string; c: string; d?: number }; // d = length, for a long video
}
const MAX_HIST = 600;

/** One YouTube API spend made from the app (Channels → Add lookups). */
export interface ApiUse {
  at: number;
  units: number;
  what: string;
}
const MAX_API_LOG = 300;

export type Src = "all" | "yt" | "fb";
/** YouTube channel size: small (under 50K subscribers), medium (50K–500K) or big (500K and up). */
export type Size = "s" | "m" | "b";
export const sizeOf = (subs = 0): Size => (subs >= 500_000 ? "b" : subs >= 50_000 ? "m" : "s");

/** Settings that stay on each device. */
export interface DevicePrefs {
  muted: boolean;
  tab: Tab;
  win: Win;
  rev: boolean; // Most viewed / Newest the other way round (fewest views first, oldest first)
  bk: "score" | "hi" | "lo"; // Breakouts order: by breakout score (the usual), most views first, or fewest views first
  bkGroup: boolean; // Breakouts shown in blocks, one channel after another
  skip: number[]; // the three "Skip ahead" buttons on Home (how many Shorts each jumps over)
  minV: number; // fewest views a Short must have (0 = any)
  maxV: number; // most views a Short may have (0 = no limit), so a range like 50K–100K can be picked
  cats: CatId[]; // categories picked in the top bar (none = All)
  list: string; // a channel list's feed (its id), "" = all channels
  lang: Lang | "all"; // language filter
  src: Src; // where a Short is from: all, YouTube only or Facebook only (Shorts only; long videos are all YouTube)
  size: Size[]; // YouTube channel sizes shown (at least one; all three = every size)
  days: string[]; // special days picked (Eid, Victory Day…; none = no day filter)
  dayMode: "about" | "past"; // about the day, or about it and posted before it in past years ("Last year's")
  dayProd: string; // the brand calendar's product type (clothing, food…; "" = all products)
  ad: string; // the ad type picked in the Famous Brand Ads topic ("" = all; adtype.ts)
  lastActive: number; // unix seconds
  prevVisit: number; // unix seconds — start of "NEW since last visit"
  histPaused: boolean; // don't record watch history on this device
  tipsSeen: boolean; // first-time tips shown
  dataSaver: "auto" | "on" | "off"; // auto = on when the connection is slow
  rate: number; // playback speed
  autoFull: boolean; // go full screen on the first tap (phones, in the browser)
  volume: number; // 0–100
  endMode: "loop" | "next" | "stop"; // when a video ends: play it again, go to the next one, or stop
  listRepeat: boolean; // at the end of a list, start it again (with endMode "next")
  shuffle: boolean; // play playlists in a shuffled order
  sv: number; // version of this saved data on the device (see migrateLocal)
}

export type State = Shared & DevicePrefs;

/** Every change is recorded as a small operation, so two devices can merge without overwriting each other. */
export type Op =
  | { t: "save"; id: string; i?: number } // i = position to put it back at (undo)
  | { t: "unsave"; id: string }
  | { t: "hide"; h: string }
  | { t: "unhide"; h: string }
  | { t: "seen"; id: string; at: number }
  | { t: "bad"; id: string }
  | { t: "learn"; h: string; cat: string; d: number }
  | { t: "resetLearn" }
  | { t: "clearSeen" }
  | { t: "api"; at: number; units: number; what: string }
  | { t: "watch"; item: HistItem }
  | { t: "histDel"; id: string }
  | { t: "histClear" }
  | { t: "catFix"; id: string; cats: CatId[] } // empty cats = back to automatic
  | { t: "adFix"; id: string; ad: string } // "" = back to the automatic ad type
  | { t: "refFix"; id: string; a: 0 | 1 | null } // 1 belongs, 0 doesn't, null = back to automatic
  | { t: "listNew"; id: string; name: string; icon: string }
  | { t: "listEdit"; id: string; name: string; icon: string }
  | { t: "listDrop"; id: string } // delete the list (not its channels)
  | { t: "listAdd"; id: string; h: string } // put a channel in a list
  | { t: "listRemove"; id: string; h: string }
  | { t: "manAdd"; v: ManualVideo } // add a Facebook video (or put a deleted one back)
  | { t: "manEdit"; v: ManualVideo }
  | { t: "manDel"; id: string } // also takes it out of Saved
  | { t: "pageSet"; p: FbPage } // add or change a Facebook page
  | { t: "activity"; e: ActivityEntry } // a line of the activity log
  | { t: "note"; id: string; x: string; at: number; ti?: string } // write a note on a video (empty text = delete it)
  | PlaylistOp // a playlist: new, renamed/reordered, a video added, deleted (playlistdata.ts)
  | TopicOp // a topic: new, changed, a video pinned, a note, a link (topicdata.ts)
  | { t: "restore"; data: Snap; mode: "merge" | "replace" }; // undo an erase / restore a backup

const STORAGE_KEY = "ecomgy-reel-feed.v1";
const PENDING_KEY = "ecomgy-reel-feed.pending";
export const MAX_SEEN = 20000;
export const SHARED_KEYS = [
  "saved",
  "hidden",
  "seen",
  "bad",
  "affCh",
  "affCat",
  "apiLog",
  "hist",
  "catFix",
  "adFix",
  "refFix",
  "lists",
  "manual",
  "fbPages",
  "notes",
  "activity",
  "topics",
  "playlists",
] as const;

export const emptyShared = (): Shared => ({
  saved: [],
  hidden: [],
  seen: {},
  bad: [],
  affCh: {},
  affCat: {},
  apiLog: [],
  hist: [],
  catFix: {},
  adFix: {},
  refFix: {},
  lists: defaultLists(),
  manual: [],
  fbPages: [],
  notes: {},
  activity: [],
  topics: [],
  playlists: [],
});

const defaults = (): State => ({
  ...emptyShared(),
  muted: true,
  tab: "foryou",
  win: "all",
  rev: false,
  bk: "score",
  bkGroup: false,
  skip: [25, 50, 100],
  minV: 0,
  maxV: 0,
  cats: [],
  list: "",
  lang: "all",
  src: "all",
  size: ["s", "m", "b"],
  days: [],
  dayMode: "about",
  dayProd: "",
  ad: "",
  lastActive: 0,
  prevVisit: 0,
  histPaused: false,
  tipsSeen: false,
  dataSaver: "auto",
  rate: 1,
  autoFull: true,
  volume: 100,
  endMode: "loop",
  listRepeat: false,
  shuffle: false,
  sv: LOCAL_VERSION,
});

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    /* storage blocked or corrupt */
  }
  return fallback;
}

/**
 * Versions of the saved data. Bump a version and add a step to the migration when the shape changes,
 * so data saved by an older version of the app is upgraded instead of breaking.
 *   LOCAL_VERSION — this device (localStorage).  FILE_VERSION — the synced user-state.json.
 */
export const LOCAL_VERSION = 3;
/** Choices for the views filter as [fewest, most] (0 = no limit): "at least" steps first, then ranges. */
export const VIEW_BANDS: [number, number][] = [
  [0, 0],
  [1000, 0],
  [10_000, 0],
  [50_000, 0],
  [100_000, 0],
  [250_000, 0],
  [500_000, 0],
  [1_000_000, 0],
  [5_000_000, 0],
  [1000, 10_000],
  [10_000, 50_000],
  [50_000, 100_000],
  [100_000, 250_000],
  [250_000, 500_000],
  [500_000, 1_000_000],
  [1_000_000, 5_000_000],
];
export const VIEW_MINS = [...new Set(VIEW_BANDS.map(([a]) => a))];
export const FILE_VERSION = 13; // 3: channel lists. 4: added Facebook videos. 5: notes. 6: activity log. 7: topics. 8: playlists. 9: reminders on topics. 10: labels on topics. 11: starred topics. 12: ad-type fixes. 13: ✓ / ✗ answers (older apps must not write the file and drop them)

export function migrateLocal(raw: Partial<State> & Record<string, unknown>): State {
  const s = { ...defaults(), ...raw } as State;
  // v1 → v2: data written before versioning existed; make sure every list/map exists and has the right type
  if (!raw.sv || raw.sv < 2) {
    for (const k of ["saved", "hidden", "bad", "apiLog", "hist"] as const) if (!Array.isArray(s[k])) (s as any)[k] = [];
    for (const k of ["seen", "affCh", "affCat"] as const) if (!s[k] || typeof s[k] !== "object") (s as any)[k] = {};
  }
  // v2 → v3: one category (`cat`) → several (`cats`) + a language filter; old "bangla" was a language
  if (!raw.sv || raw.sv < 3) {
    const old = typeof raw.cat === "string" ? raw.cat : "all";
    s.cats = old === "all" ? [] : normCats(LEGACY[old] ?? [old]);
    if (old === "bangla") s.lang = "bn";
    delete (s as any).cat;
    if (!s.catFix || typeof s.catFix !== "object") s.catFix = {};
  }
  s.cats = normCats(s.cats);
  s.adFix = normAdFix(raw.adFix);
  s.refFix = normRefFix(raw.refFix);
  if (!isAd(s.ad)) s.ad = "";
  s.lists = normLists(raw.lists);
  s.manual = normManual(raw.manual);
  s.fbPages = normPages(raw.fbPages);
  s.notes = normNotes(raw.notes);
  s.activity = normActivity(raw.activity);
  s.topics = normTopics(raw.topics);
  s.playlists = normPlaylists(raw.playlists);
  if (!["loop", "next", "stop"].includes(s.endMode)) s.endMode = "loop";
  s.listRepeat = s.listRepeat === true;
  s.shuffle = s.shuffle === true;
  adoptManualNotes(s);
  if (typeof s.list !== "string" || (s.list && !s.lists.some((l) => l.id === s.list))) s.list = "";
  if (!["all", "bn", "en", "hi"].includes(s.lang)) s.lang = "all";
  if (!["all", "yt", "fb"].includes(s.src)) s.src = "all";
  s.size = (["s", "m", "b"] as Size[]).filter((k) => Array.isArray(s.size) && s.size.includes(k));
  if (!s.size.length) s.size = ["s", "m", "b"];
  s.days = Array.isArray(s.days) ? s.days.filter((x) => typeof x === "string").slice(0, 20) : [];
  if (s.dayMode !== "past") s.dayMode = "about";
  if (typeof s.dayProd !== "string" || !/^[a-z]{0,8}$/.test(s.dayProd)) s.dayProd = "";
  if (!VIEW_BANDS.some(([a, b]) => a === s.minV && b === (s.maxV ?? 0))) {
    s.minV = 0;
    s.maxV = 0;
  }
  s.maxV = s.maxV ?? 0;
  s.rev = s.rev === true;
  s.bkGroup = s.bkGroup === true;
  if (!["score", "hi", "lo"].includes(s.bk)) s.bk = "score";
  s.skip =
    Array.isArray(s.skip) && s.skip.length === 3 && s.skip.every((n) => Number.isInteger(n) && n >= 1 && n <= 5000)
      ? [...s.skip]
      : [25, 50, 100];
  if (!["all", "365", "90", "30", "7", "1"].includes(s.win)) s.win = "all";
  s.sv = LOCAL_VERSION;
  return s;
}

export const state: State = migrateLocal(read<Partial<State> & Record<string, unknown>>(STORAGE_KEY, {}));

/** The text saved on the device under this name (null = nothing, or storage is blocked). */
function rawOf(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
// Every waiting change has a number: which tab made it + that tab's count ("k3x9a2:14"). It lives beside the
// change (never inside it, so it can't end up in your data) and is written with it to the device. Tabs share
// one short note of what has been uploaded ("k3x9a2" up to 14), so no tab uploads a change a second time.
const UPLOADED_KEY = "ecomgy-reel-feed.uploaded";
const opIds = new WeakMap<Op, string>();
const TAB = Math.random().toString(36).slice(2, 10);
let opSeq = 0;
const numberOp = (op: Op) => {
  opIds.set(op, `${TAB}:${++opSeq}`);
  return op;
};
/** Reads the list of waiting changes as written by `encodePending` (or by an older version: without numbers). */
function decodePending(): Op[] {
  const list = read<unknown>(PENDING_KEY, []);
  if (!Array.isArray(list)) return [];
  return (list as (Op & { q?: string })[]).map(({ q, ...op }, i) => {
    opIds.set(op as Op, q ?? `${JSON.stringify(op)}:${i + 1}`); // from an older version: its own text, so every tab gives it the same number
    return op as Op;
  });
}
const encodePending = (ops: Op[]) => JSON.stringify(ops.map((op) => ({ ...op, q: opIds.get(op) })));
const splitId = (id = "") => {
  const at = id.lastIndexOf(":");
  return [id.slice(0, at), Number(id.slice(at + 1))] as const;
};
const readUploaded = () => read<Record<string, number>>(UPLOADED_KEY, {});
/** Leaves out the changes some tab has already uploaded. */
function stillWaiting(ops: Op[]): Op[] {
  const done = readUploaded();
  return ops.filter((op) => {
    const [tab, n] = splitId(opIds.get(op));
    return n > (done[tab] ?? 0);
  });
}
const rawPendingAtStart = rawOf(PENDING_KEY);
/** Changes not yet uploaded to GitHub. Kept locally so nothing is lost offline. */
export const pending: Op[] = stillWaiting(decodePending());

/** These changes are in the cloud now: stop keeping them, in this tab and (through the shared note) in the others. */
export function markUploaded(ops: Op[]) {
  if (!ops.length) return;
  const gone = new Set(ops);
  const left = pending.filter((op) => !gone.has(op));
  pending.splice(0, pending.length, ...left);
  const done = readUploaded();
  for (const op of ops) {
    const [tab, n] = splitId(opIds.get(op));
    done[tab] = Math.max(n, done[tab] ?? 0);
  }
  try {
    localStorage.setItem(UPLOADED_KEY, JSON.stringify(Object.fromEntries(Object.entries(done).slice(-200))));
  } catch {
    /* storage full: another open tab may send these again */
  }
}
const MAX_PENDING = 5000;

/** Keeps the upload queue bounded after long offline periods: drops the least important changes first. */
export function capPending(list: Op[], max = MAX_PENDING) {
  if (list.length <= max) return;
  for (const kind of ["seen", "learn", "api", "activity"] as const) {
    for (let i = 0; i < list.length && list.length > max; ) {
      if (list[i].t === kind) list.splice(i, 1);
      else i++;
    }
  }
  if (list.length > max) list.splice(0, list.length - max);
}

let timer: number | undefined;
let dirty = false;

// ---------- several tabs at once ----------
// Each tab holds its own copy of your data and saves all of it to the same place on the device. Without
// care the last tab to save would wipe what the others added (the browser extension opens a new tab for
// every batch of videos). So: before saving, a tab takes in whatever another tab saved since it last
// looked (nothing is ever removed by this), and tabs hear about each other's saves at once.
/** What this tab last read from, or wrote to, the device — a different text there means another tab saved. */
let lastState = rawOf(STORAGE_KEY);
let lastPending = rawPendingAtStart;
const otherTabListeners: (() => void)[] = [];
/** Called (after a moment) when something from another tab was added to this one, so the screen can refresh. */
export function onOtherTab(fn: () => void) {
  otherTabListeners.push(fn);
}
const sizes = (s: State) =>
  [s.saved, s.hidden, s.bad, s.hist, s.manual, s.lists, s.fbPages, s.topics, s.playlists].map((a) => a.length).join() +
  [s.seen, s.notes, s.catFix, s.adFix, s.refFix, s.affCh].map((o) => Object.keys(o).length).join();

/** Changes that must not be repeated on a copy that already has them (they add up), or never need it. */
const NOT_AGAIN = new Set<string>(["learn", "resetLearn", "api", "activity"]);

/** Adds what other tabs saved since this one last looked. Returns true if it added anything. */
export function takeInOtherTabs(): boolean {
  const before = `${sizes(state)}|${pending.length}`;
  try {
    const rawState = rawOf(STORAGE_KEY);
    if (rawState && rawState !== lastState) {
      lastState = rawState;
      mergeInto(state, sharedOf(migrateLocal(JSON.parse(rawState)))); // union: adds what's missing…
      for (const op of pending) if (!NOT_AGAIN.has(op.t)) applyOp(state, op); // …but not what you just took out here
    }
    const left = stillWaiting(pending); // another tab uploaded these for us
    if (left.length < pending.length) pending.splice(0, pending.length, ...left);
    const rawPending = rawOf(PENDING_KEY);
    if (rawPending && rawPending !== lastPending) {
      lastPending = rawPending;
      // changes the other tab made that this one hasn't seen (a delete, for instance): do them here too and keep them to upload
      // (a change missing from its list proves nothing: two tabs may have written at the same moment)
      const have = new Set(pending.map((o) => opIds.get(o)));
      for (const op of stillWaiting(decodePending())) {
        if (have.has(opIds.get(op))) continue;
        applyOp(state, op);
        pending.push(op);
      }
    }
  } catch {
    /* unreadable: leave things as they are */
  }
  return `${sizes(state)}|${pending.length}` !== before;
}

let adoptTimer: number | undefined;
function tellOtherTabListeners() {
  window.setTimeout(() => {
    for (const fn of otherTabListeners) fn();
  }, 0);
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== null && e.key !== STORAGE_KEY && e.key !== PENDING_KEY && e.key !== UPLOADED_KEY) return;
    clearTimeout(adoptTimer); // the two keys are written one after the other: look once, after both
    adoptTimer = window.setTimeout(() => {
      if (takeInOtherTabs()) tellOtherTabListeners(); // (not written back: it's already on the device)
    }, 0);
  });
}

let saveFailedHook: (() => void) | undefined;
let saveWarned = false;
/** Called once when the device refuses to save (storage full or blocked), so the app can warn you. */
export function onSaveFailed(fn: () => void) {
  saveFailedHook = fn;
}

function writeToDevice() {
  trimSeen(state);
  const a = JSON.stringify(state);
  const b = encodePending(pending);
  localStorage.setItem(STORAGE_KEY, a);
  lastState = a;
  localStorage.setItem(PENDING_KEY, b);
  lastPending = b;
  saveWarned = false;
}

/** Storage full: drop the least useful things (what you've seen, the watch history, the API log) to make room. */
function makeRoom() {
  const ids = Object.keys(state.seen).sort((x, y) => state.seen[y] - state.seen[x]);
  for (const id of ids.slice(5000)) delete state.seen[id];
  state.hist = state.hist.slice(0, 200);
  state.apiLog = state.apiLog.slice(0, 50);
}

/** Write to the device now. */
export function flushPersist() {
  clearTimeout(timer);
  if (!dirty) return;
  dirty = false;
  const added = takeInOtherTabs(); // never wipe what another tab saved
  try {
    writeToDevice();
  } catch {
    try {
      makeRoom();
      writeToDevice();
    } catch {
      dirty = true; // try again at the next chance (the changes are still in memory)
      if (!saveWarned) {
        saveWarned = true;
        saveFailedHook?.();
      }
    }
  }
  if (added) tellOtherTabListeners();
}

/** Save soon (batched, so rapid changes cost one write). Flushed immediately when the app is closed or hidden. */
export function persist() {
  dirty = true;
  clearTimeout(timer);
  timer = window.setTimeout(flushPersist, 300);
}

// Never lose the last changes: write right away when the page is closed, reloaded or sent to the background.
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushPersist);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPersist();
  });
}

function trimSeen(s: Shared) {
  const ids = Object.keys(s.seen);
  if (ids.length <= MAX_SEEN) return;
  ids.sort((a, b) => s.seen[a] - s.seen[b]);
  for (const id of ids.slice(0, ids.length - MAX_SEEN)) delete s.seen[id];
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Applies one change to a copy of the data. Used locally and when merging with GitHub. */
export function applyOp(s: Shared, op: Op) {
  switch (op.t) {
    case "save":
      if (!s.saved.includes(op.id)) s.saved.splice(clamp(op.i ?? 0, 0, s.saved.length), 0, op.id);
      break;
    case "unsave":
      s.saved = s.saved.filter((id) => id !== op.id);
      break;
    case "hide":
      if (!s.hidden.includes(op.h)) s.hidden.push(op.h);
      break;
    case "unhide":
      s.hidden = s.hidden.filter((h) => h !== op.h);
      break;
    case "seen":
      s.seen[op.id] = Math.max(s.seen[op.id] ?? 0, op.at);
      break;
    case "bad":
      if (!s.bad.includes(op.id)) s.bad.push(op.id);
      break;
    case "learn":
      s.affCh[op.h] = clamp((s.affCh[op.h] ?? 0) + op.d, -20, 20);
      s.affCat[op.cat] = clamp((s.affCat[op.cat] ?? 0) + op.d * 0.5, -20, 20);
      break;
    case "resetLearn":
      s.affCh = {};
      s.affCat = {};
      break;
    case "clearSeen":
      s.seen = {};
      break;
    case "watch": {
      const prev = s.hist.find((h) => h.id === op.item.id);
      const item = { ...op.item, f: Math.max(op.item.f, prev && op.item.at - prev.at < 3600 ? prev.f : 0) };
      s.hist = [item, ...s.hist.filter((h) => h.id !== op.item.id)].sort((a, b) => b.at - a.at).slice(0, MAX_HIST);
      break;
    }
    case "histDel":
      s.hist = s.hist.filter((h) => h.id !== op.id);
      break;
    case "histClear":
      s.hist = [];
      break;
    case "adFix":
      if (isAd(op.ad)) s.adFix[op.id] = op.ad;
      else delete s.adFix[op.id];
      break;
    case "refFix":
      if (op.a === 0 || op.a === 1) s.refFix[op.id] = op.a;
      else delete s.refFix[op.id];
      break;
    case "catFix": {
      const cats = normCats(op.cats);
      if (cats.length) s.catFix[op.id] = cats;
      else delete s.catFix[op.id];
      break;
    }
    case "listNew":
      if (!s.lists.some((l) => l.id === op.id) && s.lists.length < MAX_LISTS)
        s.lists.push({ id: op.id, name: op.name, icon: op.icon, ch: [] });
      break;
    case "listEdit": {
      const l = s.lists.find((x) => x.id === op.id);
      if (l) Object.assign(l, { name: op.name, icon: op.icon });
      break;
    }
    case "listDrop":
      s.lists = s.lists.filter((l) => l.id !== op.id);
      break;
    case "listAdd": {
      const l = s.lists.find((x) => x.id === op.id);
      if (l && !inChList(l, op.h)) l.ch.push(op.h);
      break;
    }
    case "listRemove": {
      const l = s.lists.find((x) => x.id === op.id);
      if (l) l.ch = l.ch.filter((c) => !sameH(c, op.h));
      break;
    }
    case "manAdd":
      if (!s.manual.some((m) => m.id === op.v.id) && s.manual.length < MAX_MANUAL)
        s.manual = [op.v, ...s.manual].sort((a, b) => b.at - a.at);
      break;
    case "manEdit":
      s.manual = s.manual.map((m) => (m.id === op.v.id ? op.v : m));
      break;
    case "manDel":
      s.manual = s.manual.filter((m) => m.id !== op.id);
      s.saved = s.saved.filter((id) => id !== fbShortId(op.id));
      break;
    case "pageSet": {
      const i = s.fbPages.findIndex((p) => p.key === op.p.key);
      if (i >= 0) s.fbPages[i] = op.p;
      else s.fbPages.push(op.p);
      break;
    }
    case "note": {
      const old = s.notes[op.id];
      if (old && old.at > op.at) break; // a newer note (from another device) stays
      const x = op.x.slice(0, MAX_NOTE);
      if (!x.trim()) delete s.notes[op.id];
      else if (old || Object.keys(s.notes).length < MAX_NOTES)
        s.notes[op.id] = { x, at: op.at, ti: (op.ti ?? old?.ti ?? "").slice(0, 200) };
      break;
    }
    case "plNew":
    case "plSet":
    case "plAdd":
    case "plDrop":
      applyPlaylistOp(s.playlists, op);
      break;
    case "topicNew":
    case "topicSet":
    case "topicDrop":
    case "topicVid":
    case "topicNote":
    case "topicLink":
      applyTopicOp(s.topics, op);
      break;
    case "restore":
      applyRestore(s, op.data, op.mode);
      break;
    case "activity":
      if (!s.activity.some((x) => x.i === op.e.i)) s.activity = [op.e, ...s.activity].sort((a, b) => b.at - a.at).slice(0, MAX_ACTIVITY);
      break;
    case "api":
      if (!s.apiLog.some((x) => x.at === op.at && x.what === op.what)) {
        s.apiLog = [{ at: op.at, units: op.units, what: op.what }, ...s.apiLog].sort((a, b) => b.at - a.at).slice(0, MAX_API_LOG);
      }
      break;
  }
}

/**
 * A copy of some or all of your synced data (seen = ids oldest → newest). Used for Undo and backups.
 * Only the parts present are touched.
 */
export type Snap = Partial<Omit<Shared, "seen" | "apiLog"> & { seen: string[] }>;

/** Takes a copy of the given parts (all of them by default). */
export function snap(s: Shared, keys: readonly (keyof Snap)[] = SNAP_KEYS): Snap {
  const out: Snap = {};
  for (const k of keys) {
    if (k === "seen") out.seen = Object.keys(s.seen).sort((a, b) => s.seen[a] - s.seen[b]);
    else (out as any)[k] = structuredClone(s[k]);
  }
  return out;
}
export const SNAP_KEYS = [
  "saved",
  "hidden",
  "seen",
  "bad",
  "affCh",
  "affCat",
  "hist",
  "catFix",
  "adFix",
  "refFix",
  "lists",
  "manual",
  "fbPages",
  "notes",
  "topics",
  "playlists",
] as const;

/**
 * replace = put those parts back exactly as they were (a backup restore, learning undo).
 * merge = add back what was removed, keeping anything added since (undo of a clear, from any device).
 */
export function applyRestore(s: Shared, d: Snap, mode: "merge" | "replace") {
  if (mode === "replace") {
    for (const k of SNAP_KEYS) {
      if (d[k] === undefined) continue;
      if (k === "seen") {
        s.seen = {};
        d.seen?.forEach((id, i) => {
          s.seen[id] = i + 1;
        });
      } else (s as any)[k] = structuredClone(d[k]);
    }
    return;
  }
  d.saved?.forEach((id, i) => {
    applyOp(s, { t: "save", id, i });
  });
  for (const h of d.hidden ?? []) applyOp(s, { t: "hide", h });
  for (const id of d.bad ?? []) applyOp(s, { t: "bad", id });
  d.seen?.forEach((id, i) => {
    if (!(id in s.seen)) s.seen[id] = i + 1;
  });
  for (const item of d.hist ?? []) if (!s.hist.some((h) => h.id === item.id)) applyOp(s, { t: "watch", item });
  for (const [k, v] of Object.entries(d.affCh ?? {})) if (!(k in s.affCh)) s.affCh[k] = v;
  for (const [k, v] of Object.entries(d.affCat ?? {})) if (!(k in s.affCat)) s.affCat[k] = v;
  for (const [id, cats] of Object.entries(d.catFix ?? {})) if (!(id in s.catFix)) s.catFix[id] = cats;
  for (const [id, ad] of Object.entries(normAdFix(d.adFix))) if (!(id in s.adFix)) s.adFix[id] = ad;
  for (const [id, a] of Object.entries(normRefFix(d.refFix))) if (!(id in s.refFix)) s.refFix[id] = a;
  if (d.lists) mergeLists(s, d.lists);
  mergeManual(s, d);
  for (const [id, n] of Object.entries(normNotes(d.notes))) applyOp(s, { t: "note", id, x: n.x, at: n.at, ti: n.ti });
  mergeTopics(s.topics, d.topics);
  mergePlaylists(s.playlists, d.playlists);
}

/** Adds back Facebook videos and pages that are missing (keeps everything already there). */
function mergeManual(s: Shared, from: Partial<Pick<Shared, "manual" | "fbPages">>) {
  for (const p of normPages(from.fbPages)) if (!s.fbPages.some((x) => x.key === p.key)) applyOp(s, { t: "pageSet", p });
  const have = new Set(s.manual.map((m) => m.id));
  for (const v of normManual(from.manual)) if (!have.has(v.id)) applyOp(s, { t: "manAdd", v });
}

/** Adds back lists and channels that are missing (keeps everything already there). */
function mergeLists(s: Shared, from: ChList[]) {
  for (const l of normLists(from)) {
    if (!s.lists.some((x) => x.id === l.id)) applyOp(s, { t: "listNew", id: l.id, name: l.name, icon: l.icon });
    for (const h of l.ch) applyOp(s, { t: "listAdd", id: l.id, h });
  }
}

type Listener = () => void;
const listeners: Listener[] = [];
/** Lets the sync module know something changed. */
export function onChange(fn: Listener) {
  listeners.push(fn);
}

// ---------- the activity log ----------
const device = (): "phone" | "computer" =>
  typeof navigator !== "undefined" && /Mobi|Android|iPhone/i.test(navigator.userAgent) ? "phone" : "computer";
let entrySeq = 0;
function entry(k: ActivityKind, x: string, v?: string, ids?: string[]): ActivityEntry {
  const i = `${Date.now().toString(36)}${(entrySeq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return {
    i,
    at: Math.floor(Date.now() / 1000),
    d: device(),
    k,
    x,
    ...(v ? { v } : {}),
    ...(ids?.length ? { ids: ids.slice(0, 100) } : {}),
  };
}
const quoted = (t?: string) => (t?.trim() ? ` “${t.trim().slice(0, 90)}”` : "");

/** What a change means in words, worked out BEFORE it's applied (so a delete still knows the title). */
export function describeOp(op: Op, s: Shared): ActivityEntry | null {
  const list = (id: string) => s.lists.find((l) => l.id === id)?.name ?? "";
  switch (op.t) {
    case "manAdd":
      return s.manual.some((m) => m.id === op.v.id) ? null : entry("video", `Added a Facebook video${quoted(op.v.t)}`, fbShortId(op.v.id));
    case "manEdit":
      return entry("video", `Edited a Facebook video${quoted(op.v.t)}`, fbShortId(op.v.id));
    case "manDel":
      return entry("video", `Deleted a Facebook video${quoted(s.manual.find((m) => m.id === op.id)?.t)}`, fbShortId(op.id));
    case "pageSet":
      return entry(
        "video",
        `${s.fbPages.some((p) => p.key === op.p.key) ? "Updated" : "Added"} the Facebook page${quoted(op.p.name)}`,
        op.p.key,
      );
    case "note":
      return entry("note", `${op.x.trim() ? "Wrote a note" : "Deleted a note"}${op.ti ? ` on${quoted(op.ti)}` : ""}`, op.id);
    case "save":
      return entry("save", "Saved a video", op.id);
    case "unsave":
      return entry("save", "Took a video out of Saved", op.id);
    case "hide":
      return entry("channel", `Hid the channel ${op.h}`, op.h);
    case "unhide":
      return entry("channel", `Showed the channel ${op.h} again`, op.h);
    case "adFix":
      return entry("category", op.ad ? `Changed a video's ad type to ${adLabel(op.ad)}` : "Set a video's ad type back to automatic", op.id);
    case "refFix":
      return entry(
        "category",
        op.a === 1
          ? "Said a video belongs in Animated Video References"
          : op.a === 0
            ? "Said a video doesn't belong in Animated Video References"
            : "Set a video in Animated Video References back to automatic",
        op.id,
      );
    case "catFix":
      return entry(
        "category",
        op.cats.length
          ? `Changed a video's categories to ${op.cats.map(catLabel).join(", ")}`
          : "Set a video's categories back to automatic",
        op.id,
      );
    case "listNew":
      return entry("list", `Created the list${quoted(op.name)}`, op.id);
    case "listEdit":
      return entry("list", `Changed the list${quoted(op.name)}`, op.id);
    case "listDrop":
      return entry("list", `Deleted the list${quoted(list(op.id))}`, op.id);
    case "listAdd":
      return entry("list", `Put the channel ${op.h} in the list${quoted(list(op.id))}`, op.id);
    case "listRemove":
      return entry("list", `Took the channel ${op.h} out of the list${quoted(list(op.id))}`, op.id);
    case "plNew":
      return entry("playlist", `Created the playlist${quoted(op.p.name)}`, op.p.id);
    case "plSet": {
      const p = s.playlists.find((x) => x.id === op.id);
      if (!p) return null;
      if (p.name !== op.name.trim()) return entry("playlist", `Renamed the playlist${quoted(op.name)}`, op.id);
      return null; // a new order is quiet housekeeping
    }
    case "plAdd":
      return entry("playlist", `Added a video to the playlist${quoted(s.playlists.find((x) => x.id === op.id)?.name)}`, op.v);
    case "plDrop":
      return entry("playlist", `Deleted the playlist${quoted(s.playlists.find((x) => x.id === op.id)?.name)}`, op.id);
    case "topicNew":
      return entry("topic", `Started the topic${quoted(op.p.name)}`, op.p.id);
    case "topicSet": {
      const t = s.topics.find((x) => x.id === op.id);
      if (!t) return null;
      if (t.st !== op.st) return entry("topic", `Moved the topic${quoted(op.name)} to ${op.st}`, op.id);
      if (t.name !== op.name.trim() || t.why !== op.why.trim() || t.kw.join() !== op.kw.join())
        return entry("topic", `Changed the topic${quoted(op.name)}`, op.id);
      return null;
    }
    case "topicDrop":
      return entry("topic", `Deleted the topic${quoted(s.topics.find((x) => x.id === op.id)?.name)}`, op.id);
    case "topicVid": {
      const name = quoted(s.topics.find((x) => x.id === op.id)?.name);
      if (op.m === "pin") return entry("topic", `Pinned a video to the topic${name}`, op.v);
      if (op.m === "unpin") return entry("topic", `Took a video out of the topic${name}`, op.v);
      return null; // "not about this" marks are quiet housekeeping
    }
    case "topicNote":
      return entry(
        "topic",
        `${op.n.x.trim() ? "Wrote a note in" : "Deleted a note in"} the topic${quoted(s.topics.find((x) => x.id === op.id)?.name)}`,
        op.id,
      );
    case "topicLink":
      return entry(
        "topic",
        `${op.l.u.trim() ? "Added a link to" : "Removed a link from"} the topic${quoted(s.topics.find((x) => x.id === op.id)?.name)}`,
        op.id,
      );
    case "restore":
      return entry("backup", op.mode === "replace" ? "Restored a backup (replaced the data)" : "Put back what an erase had removed");
    default:
      return null;
  }
}

/** Background bookkeeping (not your own choices): it syncs in the normal minute, not at once. */
const MINOR_OPS = new Set<string>(["seen", "learn", "resetLearn", "clearSeen", "api", "watch", "histDel", "histClear", "activity", "bad"]);
export const isImportantOp = (op: Op) => !MINOR_OPS.has(op.t);
const importantListeners: ((op: Op) => void)[] = [];
/** Called after each change that should reach the cloud right away. */
export function onImportant(fn: (op: Op) => void) {
  importantListeners.push(fn);
}

/** Make a change: apply it now, remember it for the next sync, and write it down in the activity log. */
export function act(op: Op, opts: { quiet?: boolean } = {}) {
  const e = opts.quiet ? null : describeOp(op, state);
  applyOp(state, op);
  pending.push(numberOp(op));
  if (e) {
    const a: Op = { t: "activity", e };
    applyOp(state, a);
    pending.push(numberOp(a));
  }
  capPending(pending);
  persist();
  for (const fn of listeners) fn();
  if (isImportantOp(op)) for (const fn of importantListeners) fn(op);
}

/** A line in the activity log that isn't one change (for example "Added 60 videos at once"). */
export function logActivity(k: ActivityKind, x: string, v?: string, ids?: string[]) {
  act({ t: "activity", e: entry(k, x, v, ids) });
}

/** Works out where "NEW since your last visit" starts. A gap of 30+ minutes counts as a new visit. */
export function startVisit(now: number) {
  if (!state.lastActive)
    state.prevVisit = now - 2 * 86400; // first ever visit: last 48h counts as new
  else if (now - state.lastActive > 30 * 60) state.prevVisit = state.lastActive;
  state.lastActive = now;
  persist();
}

/** Nudges what the feed has learned about you. Positive = show more like this. `cat` = the Short's main category. */
export function learn(ch: { h: string }, cat: string | undefined, delta: number) {
  if (delta) act({ t: "learn", h: ch.h, cat: cat ?? "none", d: delta });
}

// ---------- file format for the GitHub copy ----------
export interface StateFile {
  v: number;
  updatedAt: string;
  saved: string[];
  hidden: string[];
  seen: string[]; // oldest -> newest
  bad: string[];
  affCh: Record<string, number>;
  affCat: Record<string, number>;
  apiLog?: ApiUse[];
  hist?: HistItem[];
  catFix?: Record<string, CatId[]>;
  adFix?: Record<string, string>;
  refFix?: RefFix;
  lists?: ChList[];
  manual?: ManualVideo[];
  fbPages?: FbPage[];
  notes?: Record<string, Note>;
  activity?: ActivityEntry[];
  topics?: Topic[];
  playlists?: Playlist[];
}

export function toFile(s: Shared): StateFile {
  trimSeen(s);
  const seen = Object.keys(s.seen).sort((a, b) => s.seen[a] - s.seen[b]);
  return {
    v: FILE_VERSION,
    updatedAt: new Date().toISOString(),
    saved: s.saved,
    hidden: s.hidden,
    seen,
    bad: s.bad,
    affCh: s.affCh,
    affCat: s.affCat,
    apiLog: s.apiLog,
    hist: s.hist,
    catFix: s.catFix,
    adFix: s.adFix,
    refFix: s.refFix,
    lists: s.lists,
    manual: s.manual,
    fbPages: s.fbPages,
    notes: s.notes,
    activity: s.activity,
    topics: s.topics,
    playlists: s.playlists,
  };
}

/** Thrown when the synced file was written by a newer version of the app than this one. */
export class NewerDataError extends Error {
  constructor() {
    super("Your data was saved by a newer version of the app. Close and reopen the app to update it, then sync continues.");
  }
}

export function fromFile(f: Partial<StateFile> | null): Shared {
  const s = emptyShared();
  if (!f) return s;
  // Never overwrite data this version doesn't understand (an old phone mustn't clobber newer data).
  if (typeof f.v === "number" && f.v > FILE_VERSION) throw new NewerDataError();
  s.saved = f.saved ?? [];
  s.hidden = f.hidden ?? [];
  s.bad = f.bad ?? [];
  s.affCh = f.affCh ?? {};
  s.affCat = f.affCat ?? {};
  s.apiLog = f.apiLog ?? [];
  s.hist = f.hist ?? [];
  for (const [id, cats] of Object.entries(f.catFix ?? {})) {
    const c = normCats(cats);
    if (c.length) s.catFix[id] = c;
  }
  s.adFix = normAdFix(f.adFix);
  s.refFix = normRefFix(f.refFix);
  s.lists = normLists(f.lists);
  s.manual = normManual(f.manual);
  s.fbPages = normPages(f.fbPages);
  s.notes = normNotes(f.notes);
  s.activity = normActivity(f.activity);
  s.topics = normTopics(f.topics);
  s.playlists = normPlaylists(f.playlists);
  adoptManualNotes(s); // notes written in the old place (version 4 files)
  (f.seen ?? []).forEach((id, i) => {
    s.seen[id] = i + 1;
  }); // keeps order; real timestamps sort after these
  return s;
}

/** Folds this device's existing data into the GitHub copy (used once, when you first connect a device). */
export function mergeInto(base: Shared, local: Shared) {
  for (const id of [...local.saved].reverse()) if (!base.saved.includes(id)) base.saved.unshift(id);
  for (const h of local.hidden) if (!base.hidden.includes(h)) base.hidden.push(h);
  for (const id of local.bad) if (!base.bad.includes(id)) base.bad.push(id);
  for (const [id, at] of Object.entries(local.seen)) base.seen[id] = Math.max(base.seen[id] ?? 0, at);
  for (const [k, v] of Object.entries(local.affCh)) if (!(k in base.affCh)) base.affCh[k] = v;
  for (const u of local.apiLog ?? []) applyOp(base, { t: "api", ...u });
  for (const h of local.hist ?? []) applyOp(base, { t: "watch", item: h });
  for (const [k, v] of Object.entries(local.affCat)) if (!(k in base.affCat)) base.affCat[k] = v;
  for (const [id, cats] of Object.entries(local.catFix ?? {})) if (!(id in base.catFix)) base.catFix[id] = cats;
  for (const [id, ad] of Object.entries(local.adFix ?? {})) if (!(id in base.adFix)) base.adFix[id] = ad;
  for (const [id, a] of Object.entries(normRefFix(local.refFix))) if (!(id in base.refFix)) base.refFix[id] = a;
  mergeLists(base, local.lists ?? []);
  mergeManual(base, local);
  for (const [id, n] of Object.entries(local.notes ?? {})) applyOp(base, { t: "note", id, x: n.x, at: n.at, ti: n.ti });
  mergeTopics(base.topics, local.topics);
  mergePlaylists(base.playlists, local.playlists);
  const have = new Set(base.activity.map((e) => e.i));
  const more = (local.activity ?? []).filter((e) => !have.has(e.i));
  if (more.length) base.activity = [...more, ...base.activity].sort((a, b) => b.at - a.at).slice(0, MAX_ACTIVITY);
}

export function sharedOf(s: State): Shared {
  return structuredClone({
    saved: s.saved,
    hidden: s.hidden,
    seen: s.seen,
    bad: s.bad,
    affCh: s.affCh,
    affCat: s.affCat,
    apiLog: s.apiLog ?? [],
    hist: s.hist ?? [],
    catFix: s.catFix ?? {},
    adFix: s.adFix ?? {},
    refFix: s.refFix ?? {},
    lists: s.lists ?? defaultLists(),
    manual: s.manual ?? [],
    fbPages: s.fbPages ?? [],
    notes: s.notes ?? {},
    activity: s.activity ?? [],
    topics: s.topics ?? [],
    playlists: s.playlists ?? [],
  });
}

export function setShared(s: Shared) {
  for (const k of SHARED_KEYS) (state as any)[k] = s[k];
  persist();
}

// ---------- notes ----------
/** Your note on a video (by its feed id), "" = none. */
export const noteOf = (id: string): string => state.notes[id]?.x ?? "";
/** Writes (or, with empty text, deletes) your note on a video. */
export function writeNote(id: string, x: string, title: string) {
  act({ t: "note", id, x, at: Math.floor(Date.now() / 1000), ti: title });
}
