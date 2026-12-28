/**
 * Fetches the LONG videos (not Shorts) of every active channel in channels.json and writes
 * public/data/long.json — the same layout as shorts.json, with one extra number per video: its length in seconds.
 *
 *   npm run fetch:long
 *
 * Runs after scripts/fetch.ts (it reuses the channel IDs that run found, in data/cache.json) and keeps its own
 * cache in data/long-cache.json. It is separate on purpose: the Shorts refresh is never touched by it.
 *
 * Quota rules (YouTube Data API, 10,000 units/day shared with the Shorts refresh):
 *  - A channel's long-video playlist ("UULF…", 1 unit per page) is read once a day per channel, newest 50 only.
 *  - View/like counts: videos under a week old about daily, older ones weekly (1 unit per 50 videos).
 *  - A run stops by itself at MAX_UNITS, so the Shorts refresh always has room. What isn't reached waits for the next run.
 *  - Per channel the website file keeps the best KEEP_PER_CHANNEL videos plus everything from the last KEEP_RECENT_DAYS days.
 *
 * The API key is read from .env (or the YOUTUBE_API_KEY env var) and is never printed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CAT_IDS, type CatId, detectLang, LANG_CODES, normCats } from "../src/categories";
import { channelNoise, channelPrior, ownBrand, pickCats, type Prior, type Scores, textScores } from "../src/classify";
import { isoSeconds } from "./duration";
import { labelFor, loadLabels } from "./labelmodel";
import { type Growth, type GrowState, growState, growthOf, growthRow, remember, type Seen, toWatch } from "./growth";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ENV_FILE = join(ROOT, ".env");
const CHANNELS_FILE = join(ROOT, "channels.json");
/** The same handle twice in channels.json would list every video twice: keep the first entry (and any "all" on a later one). */
function uniqueChannels<T extends { handle: string; all?: boolean }>(list: T[]): T[] {
  const seen = new Map<string, T>();
  for (const c of list) {
    const first = seen.get(c.handle.toLowerCase());
    if (first) first.all ||= c.all;
    else seen.set(c.handle.toLowerCase(), c);
  }
  return [...seen.values()];
}
const CACHE_DIR = join(ROOT, "data");
const SHORTS_CACHE_FILE = join(CACHE_DIR, "cache.json"); // written by scripts/fetch.ts: handle → channel id, name, picture
const CACHE_FILE = join(CACHE_DIR, "long-cache.json");
const OUT_DIR = join(ROOT, "public", "data");
const OUT_FILE = join(OUT_DIR, "long.json");

const DAY = 86400;
/** YouTube's rule for other people's channels: stored numbers are refreshed or deleted within 30 days. A video whose numbers are older is left out of the file until it has been refreshed. */
const MAX_STALE = 28 * DAY;
/** `npm run fetch:long -- --limit=3` tries only the first 3 channels (a cheap test run; its file is only for looking at). */
const LIMIT = Number(process.argv.find((a) => a.startsWith("--limit="))?.slice(8)) || 0;
const MAX_UNITS = 3000; // this run's share of the daily quota
const CHECK_EVERY = 20 * 3600; // each channel's playlist about once a day
const NO_LONG_RECHECK = 7 * DAY; // a channel with no long videos is looked at again weekly
const WATCH_RISING = 1000; // long videos that are growing are read daily, at most this many (20 units a day)
const KEEP_PER_CHANNEL = 80;
const TARGET_PAGES = 8; // dig back through each channel's last 400 long videos (1 unit per page of 50)
const PAGES_PER_RUN = 4; // ...at most this many pages per channel per run, and
const BACKFILL_UNITS = 1500; // at most this many units of digging per run, so each run still has room for new videos and stats
const KEEP_RECENT_DAYS = 60;
const CONCURRENCY = 8;
const MIN_SECONDS = 61; // YouTube Shorts can be up to 3 minutes; the long-video playlist has none, this is only a safety net
const BENGALI = /[ঀ-৿]/;

interface ChannelInput {
  name: string;
  handle: string;
  cats?: string[];
  cat?: string;
  id?: string;
  status?: "removed";
  all?: boolean; // keep EVERY long video of this channel (dig through its whole list; no keep limit)
}
interface LongChannel {
  checkedAt?: number;
  noLong?: boolean;
  pages?: number; // pages of its long-video list read so far (newest first)
  next?: string; // where the next page starts
  end?: boolean; // the list has been read to its end
  known: string[]; // newest first
}
interface LongVideo {
  ch: string; // handle
  t: string;
  p: number;
  v: number;
  l: number;
  c: number;
  dur: number;
  emb: boolean;
  s: number; // stats refreshed at
  d?: string;
  tg?: string[];
  tp?: string[];
  yc?: number;
  g?: Seen[]; // earlier view counts of the last days (growth.ts)
}
interface LongCache {
  channels: Record<string, LongChannel>;
  videos: Record<string, LongVideo>;
  grow?: GrowState;
}

function readKey(): string | undefined {
  if (process.env.YOUTUBE_API_KEY) return process.env.YOUTUBE_API_KEY.trim();
  if (!existsSync(ENV_FILE)) return undefined;
  return readFileSync(ENV_FILE, "utf8").match(/^\s*YOUTUBE_API_KEY\s*=\s*["']?([^"'\s]+)/m)?.[1];
}
const KEY = readKey();
if (!KEY) {
  console.error("Missing YOUTUBE_API_KEY in .env");
  process.exit(1);
}

let units = 0;
class QuotaError extends Error {}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const overBudget = () => units >= MAX_UNITS;

/** Calls the YouTube Data API. Returns null on 404. Never logs the URL (it contains the key). */
async function yt(endpoint: string, params: Record<string, string | number>): Promise<any | null> {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  url.searchParams.set("key", KEY!);
  for (let attempt = 0; ; attempt++) {
    units++;
    let res: Response;
    try {
      res = await fetch(url);
    } catch {
      if (attempt < 2) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      throw new Error(`Network error calling ${endpoint}`);
    }
    if (res.ok) return res.json();
    const body: any = await res.json().catch(() => ({}));
    const reason: string = body?.error?.errors?.[0]?.reason ?? "";
    if (res.status === 404) return null;
    if (res.status === 403 && /quota/i.test(reason)) throw new QuotaError("Daily YouTube API quota is used up.");
    if (res.status >= 500 && attempt < 2) {
      await sleep(1000 * (attempt + 1));
      continue;
    }
    throw new Error(`${endpoint} failed: HTTP ${res.status} ${reason} ${body?.error?.message ?? ""}`.trim());
  }
}

async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}
const chunk = <T>(arr: T[], size: number) =>
  Array.from({ length: Math.ceil(arr.length / size) }, (_, i) => arr.slice(i * size, i * size + size));

function cleanDesc(desc: string) {
  return desc
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, 700);
}
const median = (nums: number[]) => {
  const s = [...nums].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
function percentiles(values: number[]) {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(values.length);
  const denom = Math.max(1, values.length - 1);
  for (const [rank, [, i]] of order.entries()) out[i] = rank / denom;
  return out;
}
/** How often a video's numbers are refreshed, by age. */
const statsInterval = (ageSec: number) => (ageSec < 7 * DAY ? 20 * 3600 : ageSec < 60 * DAY ? 3 * DAY : 14 * DAY);
const r2 = (n: number) => Math.round(n * 100) / 100;

async function main() {
  const t0 = Date.now();
  const now = Math.floor(t0 / 1000);
  const list = uniqueChannels(JSON.parse(readFileSync(CHANNELS_FILE, "utf8")) as ChannelInput[]);
  const shortsCache: { channels?: Record<string, { id: string; title: string; thumb: string; subs: number }> } = existsSync(
    SHORTS_CACHE_FILE,
  )
    ? JSON.parse(readFileSync(SHORTS_CACHE_FILE, "utf8"))
    : {};
  const cache: LongCache = existsSync(CACHE_FILE) ? JSON.parse(readFileSync(CACHE_FILE, "utf8")) : { channels: {}, videos: {} };
  const save = () => {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(CACHE_FILE, JSON.stringify(cache));
  };

  const active = list
    .filter((c) => c.status !== "removed")
    .map((c) => ({ c, info: shortsCache.channels?.[c.handle], id: shortsCache.channels?.[c.handle]?.id ?? c.id }))
    .filter((x): x is typeof x & { id: string } => Boolean(x.id))
    .slice(0, LIMIT || undefined);
  const listed = new Set(list.map((c) => c.handle));
  for (const [h, ch] of Object.entries(cache.channels)) {
    if (listed.has(h)) continue;
    for (const id of ch.known) delete cache.videos[id];
    delete cache.channels[h];
  }

  // 1. New long videos: each channel's newest page about once a day; older ones are dug up over a few runs
  let digUnits = 0;
  const allOf = new Set(active.filter(({ c }) => c.all).map(({ c }) => c.handle));
  const wantsDig = (ch?: LongChannel, handle = "") => !ch?.end && (allOf.has(handle) || (ch?.pages ?? 0) < TARGET_PAGES);
  const due = active.filter(({ c }) => {
    const ch = cache.channels[c.handle];
    return !ch?.checkedAt || wantsDig(ch, c.handle) || now - ch.checkedAt >= (ch.noLong ? NO_LONG_RECHECK : CHECK_EVERY);
  });
  console.log(`Long videos: checking ${due.length} of ${active.length} channels...`);
  let newCount = 0;
  let stopped = false;
  let failed: Error | undefined;
  try {
    await pool(due, CONCURRENCY, async ({ c, id }) => {
      if (overBudget()) {
        stopped = true;
        return;
      }
      const ch = cache.channels[c.handle] ?? { known: [] };
      cache.channels[c.handle] = ch;
      const have = new Set(ch.known);
      const playlistId = `UULF${id.slice(2)}`;
      // remembered page by page, together with the place we've read to: if a later page fails, nothing read is lost
      const take = (j: { items?: { contentDetails?: { videoId?: string } }[] }, newest = false) => {
        const fresh: string[] = [];
        for (const it of j.items ?? []) {
          const vid = it.contentDetails?.videoId;
          if (vid && !have.has(vid)) {
            have.add(vid);
            fresh.push(vid);
          }
        }
        ch.known = newest ? [...fresh, ...ch.known] : [...ch.known, ...fresh];
        newCount += fresh.length;
      };
      // the newest page (new uploads): once a day, or on the first look
      if (!ch.checkedAt || ch.pages === undefined || now - ch.checkedAt >= (ch.noLong ? NO_LONG_RECHECK : CHECK_EVERY)) {
        const j = await yt("playlistItems", { part: "contentDetails", playlistId, maxResults: 50 });
        ch.checkedAt = now;
        if (!j) {
          ch.noLong = ch.known.length === 0;
          return;
        }
        ch.noLong = false;
        take(j, true);
        if (ch.pages === undefined) {
          ch.pages = 1;
          ch.next = j.nextPageToken;
          ch.end = !j.nextPageToken;
        }
      }
      // older pages: a few per run, within the digging allowance
      for (
        let n = 0;
        n < (allOf.has(c.handle) ? 40 : PAGES_PER_RUN) && wantsDig(ch, c.handle) && ch.next && digUnits < BACKFILL_UNITS && !overBudget();
        n++
      ) {
        digUnits++;
        const j = await yt("playlistItems", { part: "contentDetails", playlistId, maxResults: 50, pageToken: ch.next });
        if (!j) {
          ch.next = undefined; // the saved place went stale: start the digging over next time
          ch.pages = undefined;
          break;
        }
        take(j);
        ch.pages = (ch.pages ?? 1) + 1;
        ch.next = j.nextPageToken;
        ch.end = !j.nextPageToken;
      }
    });

    // 2. Numbers and details, by age (1 unit per 50 videos)
    const owner = new Map<string, string>();
    for (const { c } of active) for (const id of cache.channels[c.handle]?.known ?? []) owner.set(id, c.handle);
    const rising = toWatch(Object.entries(cache.videos), 7 * DAY, WATCH_RISING);
    const needStats = [...owner.keys()].filter((id) => {
      const v = cache.videos[id];
      return !v || now - v.s >= (rising.has(id) ? 20 * 3600 : statsInterval(now - v.p));
    });
    needStats.sort((a, b) => (cache.videos[a]?.s ?? 0) - (cache.videos[b]?.s ?? 0)); // the stalest first, so a run that stops early never leaves the oldest numbers behind
    console.log(`Long videos: updating ${needStats.length} of ${owner.size} (${newCount} new)...`);
    const missing = new Set(needStats);
    await pool(chunk(needStats, 50), CONCURRENCY, async (batch) => {
      if (overBudget()) {
        stopped = true;
        for (const id of batch) missing.delete(id); // not looked at yet: keep what we have
        return;
      }
      const j = await yt("videos", {
        part: "snippet,statistics,status,contentDetails,topicDetails",
        id: batch.join(","),
        maxResults: 50,
      });
      for (const it of j?.items ?? []) {
        missing.delete(it.id);
        const title: string = it.snippet?.title ?? "";
        cache.videos[it.id] = {
          ch: owner.get(it.id)!,
          t: title,
          p: Math.floor(Date.parse(it.snippet?.publishedAt) / 1000) || 0,
          v: Number(it.statistics?.viewCount ?? 0),
          l: Number(it.statistics?.likeCount ?? 0),
          c: Number(it.statistics?.commentCount ?? 0),
          dur: isoSeconds(it.contentDetails?.duration),
          emb: it.status?.embeddable !== false && it.status?.privacyStatus !== "private",
          s: now,
          d: cleanDesc(it.snippet?.description ?? ""),
          tg: ((it.snippet?.tags ?? []) as string[]).slice(0, 25).map((x) => x.slice(0, 60)),
          tp: ((it.topicDetails?.topicCategories ?? []) as string[]).map((u) => decodeURIComponent(u.split("/wiki/")[1] ?? u)),
          yc: Number(it.snippet?.categoryId) || undefined,
          g: remember(cache.videos[it.id], now),
        };
      }
    });
    // deleted / private videos: forget them
    for (const id of missing) delete cache.videos[id];
    for (const ch of Object.values(cache.channels)) ch.known = ch.known.filter((id) => !missing.has(id));
  } catch (e) {
    // The day's quota ran out, or YouTube failed: the website file is still written below from what we already
    // have. Each publish replaces the whole site, so without the file it would have no long videos at all.
    failed = e as Error;
    console.log(`Long videos: ${failed.message} Using the ones we already have.`);
  } finally {
    save(); // keep progress even if the quota ran out half way
  }
  if (stopped) console.log("Long videos: stopped at this run's budget; the rest follows in the next run.");

  // 3. Score, sort into categories and write the website file
  const outChannels: Record<string, unknown>[] = [];
  const rows: {
    id: string;
    ch: number;
    v: LongVideo;
    o: number;
    e: number;
    tr: number;
    k: number[];
    lg: number;
    g: boolean;
    lab: string;
    gr: Growth | null; // growing right now (growth.ts)
  }[] = [];
  let guessed = 0;
  const labels = loadLabels(ROOT);

  for (const { c, info, id } of active) {
    const state = cache.channels[c.handle];
    const vids = (state?.known ?? [])
      .map((vid) => [vid, cache.videos[vid]] as const)
      .filter(
        (x): x is readonly [string, LongVideo] => Boolean(x[1]?.emb) && x[1].dur >= MIN_SECONDS && !(x[1].s && now - x[1].s > MAX_STALE),
      );
    if (!vids.length) continue;
    const userCats = normCats(c.cats, c.cat);
    const med = median(vids.map(([, v]) => v.v));
    const scored = vids.map(([vid, v]) => {
      const ageDays = Math.max((now - v.p) / DAY, 0.25);
      return {
        id: vid,
        v,
        ageDays,
        o: Math.log((v.v + 1) / (med + 1)),
        tr: Math.log1p(v.v / ageDays),
        e: (v.l + 3 * v.c + 1) / (v.v + 100),
        gr: growthOf(v, med, now),
      };
    });
    const best = new Set(
      [...scored]
        .sort((a, b) => b.o + b.tr - (a.o + a.tr))
        .slice(0, c.all ? scored.length : KEEP_PER_CHANNEL)
        .map((s) => s.id),
    );
    const kept = scored.filter((s) => best.has(s.id) || s.ageDays <= KEEP_RECENT_DAYS || s.gr);

    const texts = vids.map(([, v]) => ({ title: v.t, desc: v.d, tags: v.tg, topics: v.tp, ytCat: v.yc }));
    const noise = channelNoise(texts);
    const scores = new Map<string, Scores>(vids.map(([vid], i) => [vid, textScores(texts[i], noise)]));
    const counted: Prior = {};
    let confident = 0;
    for (const sc of scores.values()) {
      const r = pickCats(sc, {});
      if (r.guessed || !r.cats[0]) continue;
      counted[r.cats[0]] = (counted[r.cats[0]] ?? 0) + 1;
      confident++;
    }
    const mix: Prior = {};
    for (const [k, n] of Object.entries(counted)) mix[k as CatId] = (n ?? 0) / confident;
    const prior = channelPrior(confident >= 5 ? mix : {}, userCats);
    const bnText = vids.filter(([, v]) => BENGALI.test(`${v.t} ${v.d ?? ""}`)).length;
    const langs = new Map(vids.map(([vid, v]) => [vid, detectLang(v.t, v.d ?? "", bnText >= vids.length * 0.3)]));

    const idx = outChannels.length;
    outChannels.push({
      h: c.handle,
      n: info?.title || c.name,
      cats: userCats,
      mix: (Object.entries(mix) as [CatId, number][])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([k, v]) => [CAT_IDS.indexOf(k), Math.round(v * 100)]),
      bn: [...langs.values()].filter((l) => l === "bn").length / vids.length >= 0.3,
      subs: info?.subs ?? 0,
      thumb: info?.thumb ?? "",
      id,
      st: "active",
      cnt: kept.length,
      last: Math.max(...vids.map(([, v]) => v.p)),
    });
    for (const s of kept) {
      const sorted = ownBrand(pickCats(scores.get(s.id) ?? {}, prior), userCats);
      if (sorted.guessed) guessed++;
      rows.push({
        id: s.id,
        ch: idx,
        v: s.v,
        o: s.o,
        e: s.e,
        tr: s.tr,
        gr: s.gr,
        k: sorted.cats.map((k) => CAT_IDS.indexOf(k)),
        lg: LANG_CODES.indexOf(langs.get(s.id) ?? "en"),
        g: sorted.guessed,
        lab: labelFor(labels.model, labels.ai[s.id], s.v, sorted.cats.includes("brandads")),
      });
    }
  }

  const oP = percentiles(rows.map((r) => r.o));
  const eP = percentiles(rows.map((r) => r.e));
  const tP = percentiles(rows.map((r) => r.tr));
  // [id, channel, title, published, views, likes, comments, outlier, engagement, trending, relevance,
  //  categories, language, guessed, length in seconds, special days | ad type, growing: growthRow (the last two only when there are some)]
  const videos = rows.map((r, i) => [
    r.id,
    r.ch,
    r.v.t,
    r.v.p,
    r.v.v,
    r.v.l,
    r.v.c,
    r2(oP[i]),
    r2(eP[i]),
    r2(tP[i]),
    0.5,
    r.k,
    r.lg,
    r.g ? 1 : 0,
    r.v.dur,
    ...(r.gr ? [r.lab, growthRow(r.gr)] : r.lab ? [r.lab] : []),
  ]);
  if (failed && !videos.length) throw failed; // nothing kept from earlier runs either
  cache.grow = growState(cache.grow, rows.filter((r) => r.gr).length, now);
  save();
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    OUT_FILE,
    JSON.stringify({
      generatedAt: now,
      units,
      lab: labels.made,
      cats: CAT_IDS,
      langs: LANG_CODES,
      grow: cache.grow.on ? 1 : 0,
      channels: outChannels,
      videos,
    }),
  );
  console.log(
    `\nDone in ${((Date.now() - t0) / 1000).toFixed(1)}s — ${videos.length} long videos from ${outChannels.length} channels written to public/data/long.json (${guessed} categories guessed from the channel)`,
  );
  console.log(`API units used this run: ~${units} (this run's limit: ${MAX_UNITS})`);
  if (failed) throw failed; // still show the problem in the log
}

main().catch((err) => {
  console.error(`\n${err instanceof QuotaError ? "" : "Error: "}${err.message}`);
  console.error(`API units used before stopping: ~${units}`);
  // a quota stop must not fail the whole deploy: the Shorts are already fetched
  process.exit(err instanceof QuotaError ? 0 : 1);
});
