import { chanPick } from "./chanpick";
import { adOf } from "./adtype";
import { ANIMREF_ID, refFilter } from "./animref";
import { type CatId, groupOf, isPersonalGroup } from "./categories";
import { type Shared, type State, sizeOf } from "./store";
import type { Dataset, Short } from "./types";

/** A Short's categories: your fix if you made one, otherwise the automatic ones. Main first. */
export const videoCats = (s: Short, st: Pick<Shared, "catFix">): CatId[] => st.catFix[s.id] ?? s.k;
/** Still guessed? (your fix makes it certain) */
export const isGuessed = (s: Short, st: Pick<Shared, "catFix">) => !st.catFix[s.id] && s.g;

const WIN_DAYS: Record<string, number> = { all: Infinity, "365": 365, "90": 90, "30": 30, "7": 7, "1": 1 };

type FilterState = Pick<State, "win" | "lang" | "cats" | "hidden" | "bad" | "catFix"> &
  Partial<Pick<State, "list" | "lists" | "minV" | "maxV" | "src" | "size" | "days" | "dayMode" | "ad" | "adFix" | "refFix">>;
/** The special-days test: set by days.ts (the calendar, loaded on its own) once it has loaded. */
export const dayRule: { test?: (ids: string[], past: boolean) => (s: Short) => boolean } = {};
/** Is this Short in a channel list? (its channel is, or — an added Facebook video — you put the video itself in it) */
export const shortInList = (l: { id: string; ch: string[] }, s: Short, chHandle: string) =>
  !!s.fb?.lists.includes(l.id) || l.ch.some((c) => c.toLowerCase() === chHandle.toLowerCase());

/** The feed's filters (channel list, time range, language, categories, hidden channels) as a test for one Short. */
export function feedFilter(ds: Dataset, st: FilterState, chans: string[] = chanPick.on): (s: Short) => boolean {
  const only = chans.length ? new Set(chans) : undefined; // channels picked in Home's channel row
  const maxAge = (WIN_DAYS[st.win] ?? Infinity) * 86400;
  const minV = st.minV ?? 0;
  const maxV = st.maxV ?? 0;
  const src = st.src ?? "all";
  // channel size rules YouTube videos only (Facebook pages have no subscriber count); with Facebook picked it is not used
  const sizes = src !== "fb" && st.size && st.size.length < 3 ? new Set(st.size) : undefined;
  const now = Date.now() / 1000;
  const hidden = new Set(st.hidden);
  const bad = new Set(st.bad);
  const picked = new Set<string>(st.cats);
  const list = st.list ? st.lists?.find((l) => l.id === st.list) : undefined;
  const inList = list ? new Set(list.ch.map((h) => h.toLowerCase())) : undefined;
  const refs = list?.id === ANIMREF_ID ? refFilter(st.refFix) : undefined; // Animated Video References: brand / marketing / sales, by region
  // an ad type: only in the Famous Brand Ads topic (picked there; it stays saved but does nothing elsewhere)
  const ad = st.ad && st.cats.includes("brandads") ? st.ad : "";
  const onDay = st.days?.length && dayRule.test ? dayRule.test(st.days, st.dayMode === "past") : undefined;
  return (s) => {
    const ch = ds.channels[s.ch];
    if (!ch || ch.st === "removed" || hidden.has(ch.h) || bad.has(s.id)) return false;
    if (only && !only.has(ch.h.toLowerCase())) return false;
    if (inList && !inList.has(ch.h.toLowerCase()) && !s.fb?.lists.includes(st.list!)) return false;
    // Source: YouTube or Facebook Shorts only (a long video has a length and is always YouTube: it is not touched)
    if (src !== "all" && !s.d && (src === "fb") !== !!s.fb) return false;
    if (sizes && !s.fb && !sizes.has(sizeOf(ch.subs))) return false;
    if (now - s.p > maxAge) return false;
    if (minV && s.v < minV) return false;
    if (maxV && s.v >= maxV) return false;
    if (st.lang !== "all" && s.lg !== st.lang) return false;
    if (onDay && !onDay(s)) return false;
    if (ad && adOf(s, { adFix: st.adFix ?? {} }).ad !== ad) return false;
    const cats = videoCats(s, st);
    if (refs && !refs(s, cats, ch.h)) return false;
    if (picked.size) return cats.some((c) => picked.has(c));
    return !(cats[0] && isPersonalGroup(groupOf(cats[0]))); // Islamic and Learn Shorts have their own chips
  };
}

const STOP = new Set(
  "the and for with that this from your you are was were how why what who when into about they them their have has not but all can will its our out one more than just get got best".split(
    " ",
  ),
);
const words = (t: string): string[] => [
  ...new Set(
    t
      .toLowerCase()
      .replace(/https?:\/\/\S+/g, " ")
      .split(/[^\p{L}\p{M}\p{N}]+/u)
      .filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)),
  ),
];

/** Why a Short was picked (shown in its ⋯ menu). */
const why = new WeakMap<Short, string>();
export const whyOf = (s: Short) => why.get(s);

/**
 * What you like, from how you watched: words of the Shorts you watched to the end or saved count for, words of the
 * ones you left within seconds count against (recent ones count more). Positive and negative, per word.
 */
function taste(ds: Dataset, st: State): Map<string, number> {
  const byId = new Map<string, Short>();
  const hist = st.hist.slice(0, 300);
  const wanted = new Set<string>([...st.saved, ...hist.map((h) => h.id)]);
  for (const s of ds.videos) if (wanted.has(s.id)) byId.set(s.id, s);
  const w = new Map<string, number>();
  const add = (s: Short | undefined, weight: number) => {
    if (!s || !weight) return;
    for (const t of words(s.t)) w.set(t, (w.get(t) ?? 0) + weight);
  };
  hist.forEach((h, i) => {
    const recent = 1 - (i / 300) * 0.6; // newest 1.0 … oldest 0.4
    add(byId.get(h.id), (h.f >= 0.5 ? h.f : h.f < 0.3 ? -0.7 : 0) * recent);
  });
  for (const id of st.saved) add(byId.get(id), 1.5);
  return w;
}

/**
 * Picks the next batch of Shorts.
 * For You blends: outlier (views vs the channel's usual), engagement, trending speed, freshness, topic relevance,
 * what you've liked (channels, topics and the words of what you watched), a little randomness — then it makes room
 * for channels you haven't seen much, rests channels you just watched, and keeps a topic from running on.
 */
export function buildQueue(
  ds: Dataset,
  st: State,
  opts: { prevVisit: number; exclude: Set<string>; lastCh?: number; after?: { id: string; k: number } },
  n: number,
): { items: Short[]; recycled: boolean } {
  const now = Date.now() / 1000;
  const passes = feedFilter(ds, st);
  const allowed = (s: Short, ignoreSeen: boolean) => !opts.exclude.has(s.id) && passes(s) && (ignoreSeen || !st.seen[s.id]);
  const picked = new Set<string>(st.cats);
  /** In a category feed: Shorts mainly about it first, guessed ones last. */
  const fit = (s: Short) => {
    if (!picked.size) return 0;
    return (picked.has(videoCats(s, st)[0]) ? 0.2 : 0) - (isGuessed(s, st) ? 0.15 : 0);
  };

  // Most viewed is the true top by total views: Shorts you have already seen stay in (only this session's own repeats are left out)
  let pool = ds.videos.filter((s) => allowed(s, st.tab === "top"));
  let recycled = false;
  if (!pool.length) {
    pool = ds.videos.filter((s) => allowed(s, true));
    recycled = pool.length > 0;
  }

  // Growing: the videos that gain views unusually fast now; when you have seen those, the fastest since upload follow
  const growing = st.tab === "trending" && !!ds.grow;
  if (growing) {
    const up = pool.filter((s) => s.gr);
    if (up.length) pool = up;
  }

  const breakouts = st.tab === "popular";
  // Breakouts: only Shorts with at least 1,000 views (a few views on a tiny channel is noise), unless that leaves nothing
  if (breakouts) {
    const big = pool.filter((s) => s.v >= 1000);
    if (big.length) pool = big;
  }
  // Breakouts in views order: the real breakouts (the top fifth of views vs the channel usual), then exactly by views
  const byViews = breakouts && st.bk !== "score";
  const grouped = breakouts && st.bkGroup; // Breakouts in blocks: a channel's breakouts together
  if (byViews) {
    const strong = pool.filter((s) => s.o >= 0.8);
    if (strong.length) pool = strong;
  }
  const plain = st.tab === "newest" || st.tab === "top" || breakouts;
  const forYou = !plain && st.tab !== "trending";
  const score = (s: Short): number => {
    const ageDays = Math.max(0, (now - s.p) / 86400);
    const fresh = Math.exp(-ageDays / 10);
    switch (st.tab) {
      case "newest":
        return s.p;
      case "top": // Most viewed: plain view count (the time range picks the period)
        return s.v;
      case "trending":
        if (growing && s.gr) return s.gr.k + fit(s);
        return 0.65 * s.tr + 0.2 * fresh + 0.15 * s.e + fit(s) + Math.random() * 0.05;
      case "popular": // Breakouts: views compared with what the channel usually gets (or, if you chose, by views)
        return st.bk === "score" ? s.o : s.v;
      default: {
        const ch = ds.channels[s.ch];
        const aff = 0.5 + 0.5 * Math.tanh((st.affCh[ch.h] ?? 0) / 4 + (st.affCat[videoCats(s, st)[0] ?? "none"] ?? 0) / 8);
        const isNew = s.p > opts.prevVisit ? 0.15 : 0;
        return 0.28 * s.o + 0.14 * s.e + 0.14 * s.tr + 0.12 * fresh + 0.12 * s.r + 0.3 * aff + isNew + fit(s) + Math.random() * 0.3;
      }
    }
  };

  let scored = pool.map((s) => ({ s, k: score(s) })).sort((a, b) => b.k - a.k);
  // Most viewed / Newest the other way round (fewest views first, oldest first): a plain order, so it just flips
  const flipped = (st.rev && (st.tab === "top" || st.tab === "newest")) || (breakouts && st.bk === "lo");
  if (flipped) scored.reverse();
  // carrying on from where you got to (Most viewed / Breakouts): everything up to that Short is left out
  if (opts.after && !flipped && (st.tab === "top" || (breakouts && st.bk === "score"))) {
    const at = opts.after;
    const i = scored.findIndex((x) => x.s.id === at.id);
    scored = i >= 0 ? scored.slice(i + 1) : scored.filter((x) => x.k < at.k);
  }

  // how many of each channel you saw lately / ever
  const everSeen = new Map<number, number>();
  if (forYou) {
    const recentSeen = new Map<number, number>();
    const since = now - 3 * 86400;
    for (const s of ds.videos) {
      const at = st.seen[s.id];
      if (!at) continue;
      everSeen.set(s.ch, (everSeen.get(s.ch) ?? 0) + 1);
      if (at >= since) recentSeen.set(s.ch, (recentSeen.get(s.ch) ?? 0) + 1);
    }
    // a second look at the best 1500: your taste (words) and a rest for channels you just watched
    const likes = taste(ds, st);
    const top = scored.slice(0, 1500);
    for (const x of top) {
      const ws = words(x.s.t);
      let t = 0;
      for (const w of ws) t += likes.get(w) ?? 0;
      const sim = ws.length ? Math.tanh(t / (2 + Math.sqrt(ws.length))) : 0;
      x.k += 0.3 * sim - 0.05 * Math.min(10, recentSeen.get(x.s.ch) ?? 0);
      if (sim > 0.25) why.set(x.s, "Like Shorts you watched or saved");
    }
    top.sort((a, b) => b.k - a.k);
    scored = [...top, ...scored.slice(1500)];
  }

  // no channel more than 8 times among the 400 candidates (the same few channels would fill the feed)
  const perCh = new Map<number, number>();
  const ranked: Short[] = [];
  for (const x of scored) {
    if (ranked.length >= Math.max(400, n * 10)) break;
    const c = perCh.get(x.s.ch) ?? 0;
    if ((!byViews || grouped) && c >= (grouped ? 5 : breakouts ? 3 : 8) && (!plain || breakouts)) continue;
    perCh.set(x.s.ch, c + 1);
    ranked.push(x.s);
    if (forYou && !why.has(x.s))
      why.set(
        x.s,
        x.s.o > 0.5 ? "Doing better than usual for its channel" : x.s.tr > 0.5 ? "Trending now" : "A good match for your filters",
      );
  }

  // Most viewed and Newest are plain orders: exactly by views / by date. Mixing channels would break them (Home already keeps them exact).
  // grouped: the channels in the order of their best Short, each with its own Shorts one after another
  if (grouped) {
    const by = new Map<number, Short[]>();
    for (const s of ranked) by.set(s.ch, [...(by.get(s.ch) ?? []), s]);
    ranked.splice(0, ranked.length, ...[...by.values()].flat());
  }
  const items = plain ? ranked.slice(0, n) : diversify(ranked, n, opts.lastCh);

  // about 1 in 5: a good Short of a channel you have hardly seen, so the feed keeps widening
  if (forYou && items.length >= 5) {
    const used = new Set(items.map((s) => s.id));
    const fresh = pool.filter((s) => (everSeen.get(s.ch) ?? 0) <= 2 && s.o > 0.3 && !used.has(s.id));
    const picks: Short[] = [];
    const seenCh = new Set<number>();
    for (let i = 0; i < 40 && fresh.length && picks.length < Math.ceil(n / 5); i++) {
      const s = fresh[Math.floor(Math.random() * fresh.length)];
      if (seenCh.has(s.ch)) continue;
      seenCh.add(s.ch);
      picks.push(s);
    }
    picks.forEach((s, i) => {
      const at = Math.min(items.length, 3 + i * 5);
      if (s.ch === items[at - 1]?.ch || s.ch === items[at]?.ch) return;
      why.set(s, "Something new: a channel you haven't seen much of");
      items.splice(at, 0, s);
    });
    items.length = Math.min(items.length, n);
  }
  return { items, recycled };
}

/** Never the same channel twice in a row, at most 3 per channel in any run of 20, and a topic not more than 3 times in a row. */
function diversify(list: Short[], n: number, lastCh?: number): Short[] {
  const out: Short[] = [];
  const rest = [...list];
  const topic = (s: Short) => s.k[0];
  while (out.length < n && rest.length) {
    const prev = out.length ? out[out.length - 1].ch : lastCh;
    const recent = out.slice(-20);
    const run = out.slice(-3);
    const topicRun = run.length === 3 && run.every((r) => topic(r) === topic(run[0])) ? topic(run[0]) : undefined;
    const ok = (s: Short) => s.ch !== prev && recent.filter((r) => r.ch === s.ch).length < 3;
    let pick = rest.findIndex((s) => ok(s) && (topicRun === undefined || topic(s) !== topicRun));
    if (pick < 0) pick = rest.findIndex(ok);
    // Few channels to choose from: relax "max 3 per 20" but still never repeat the previous channel.
    if (pick < 0) pick = rest.findIndex((s) => s.ch !== prev);
    if (pick < 0) pick = 0; // only one channel left at all
    out.push(rest.splice(pick, 1)[0]);
  }
  return out;
}

/** Where a Short stands in Most viewed / Breakouts under your filters (#n) and its score; null on the other orders. */
export function placeOf(ds: Dataset, st: State, s: Short): { n: number; k: number } | null {
  if (st.tab !== "top" && st.tab !== "popular") return null;
  const passes = feedFilter(ds, st);
  const pop = st.tab === "popular";
  const key = (x: Short) => (pop ? x.o : x.v);
  const k = key(s);
  let n = 1;
  for (const x of ds.videos) if ((!pop || x.v >= 1000) && key(x) > k && passes(x)) n++;
  return { n, k };
}
