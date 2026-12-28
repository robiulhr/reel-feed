/**
 * "Growing": which videos gain views unusually fast right now. Used by both refresh scripts (fetch.ts, fetchlong.ts).
 * Every refresh of a video's numbers keeps the count it had before (`g`), so the gain of the last days can be worked
 * out. It costs no API units: the numbers are read anyway.
 */
const DAY = 86400;
/** A view count at a moment: [unix seconds, views]. */
export type Seen = [number, number];
/** The parts of a cached video this needs. s = when its numbers were read, g = earlier counts, oldest first. */
export interface Counted {
  p: number;
  v: number;
  s?: number;
  g?: Seen[];
}

/** Two kept counts are at least this far apart (new videos are read every few hours). */
const SPACING = 20 * 3600;
/** The gain is measured over about this long. */
const WINDOW = 3 * DAY;
/** YouTube's rule: numbers are refreshed or deleted within 30 days. */
const MAX_AGE = 28 * DAY;

/** The earlier counts to keep when a video's numbers are read again: `old` is how it was in the cache until now. */
export function remember(old: Counted | undefined, now: number): Seen[] | undefined {
  if (!old?.s) return undefined;
  const g = [...(old.g ?? [])];
  const last = g.at(-1);
  if (!last || old.s - last[0] >= SPACING) g.push([old.s, old.v]);
  const recent = g.filter(([at]) => now - at <= MAX_AGE);
  // one count from before the window is enough to measure from; anything older has done its work
  const before = recent.filter(([at]) => now - at >= WINDOW).length;
  const kept = recent.slice(Math.max(0, before - 1));
  return kept.length ? kept : undefined;
}

export interface Growth {
  gain: number; // views gained…
  days: number; // …in this many days
  x: number; // how many times its usual speed
  fresh: boolean; // a new video: "usual" is its channel's, not its own
  score: number; // for the order: how many views AND how unusual
}

/** Younger than this when the measuring began: every new video grows fast, so it's compared with its channel. */
const NEW = 7 * DAY;
/** A normal video gets most of its views in about this many days (to turn a channel's usual total into a speed). */
const RUN_DAYS = 7;
const MIN_GAIN = 1000;
const MIN_X = 1.5;

/** How fast a video is growing, or null when it isn't (or can't be told yet). `usualViews`: what its channel's videos usually get. */
export function growthOf(v: Counted, usualViews: number, now: number): Growth | null {
  if (!v.s || !v.g?.length || now - v.s > 4 * DAY) return null; // numbers of last week say nothing about right now
  const s = v.s;
  const base = v.g.filter(([at]) => s - at >= WINDOW).at(-1) ?? v.g[0];
  const days = (s - base[0]) / DAY;
  const gain = v.v - base[1];
  if (s - base[0] < SPACING || gain < MIN_GAIN) return null;
  const age = base[0] - v.p;
  const fresh = age < NEW;
  const usual = fresh ? usualViews / RUN_DAYS : base[1] / (age / DAY);
  const x = gain / days / Math.max(usual, 1);
  if (x < MIN_X) return null;
  // ten times the views counts as much as four times the jump; beyond 64× the jump adds nothing more
  const score = Math.log10(gain / days) + Math.log2(Math.min(x, 64)) / 2;
  return { gain, days, x, fresh, score };
}

/** For the website file: [views gained, in days, times its usual, score, 1 = compared with its channel (a new video)]. */
export const growthRow = (g: Growth) => [
  g.gain,
  Math.round(g.days * 10) / 10,
  Math.round(g.x * 10) / 10,
  Math.round(g.score * 100) / 100,
  ...(g.fresh ? [1] : []),
];

/** What a cache remembers about it: when its history began, and whether Growing has taken Trending's place. */
export interface GrowState {
  since: number;
  on?: boolean;
}
/**
 * Growing takes the place of Trending in the app once there is about a week of history (an older video is read weekly,
 * so before that only new ones can be told) and enough to show. From then on it stays.
 */
export function growState(old: GrowState | undefined, found: number, now: number): GrowState {
  const since = old?.since ?? now;
  return { since, on: old?.on || (now - since >= 7 * DAY && found >= 50) };
}

/**
 * Older videos that are rising: their numbers are read daily instead of every week or two. The strongest `max` of
 * the ones older than `minAge` (seconds; younger ones are read often anyway).
 */
export function toWatch(videos: Iterable<[string, Counted]>, minAge: number, max: number): Set<string> {
  const up: [string, number][] = [];
  for (const [id, v] of videos) {
    if (!v.s || v.s - v.p < minAge) continue;
    const g = growthOf(v, 0, v.s); // (as of when its numbers were read: this decides about reading them again)
    if (g && !g.fresh) up.push([id, g.score]);
  }
  return new Set(
    up
      .sort((a, b) => b[1] - a[1])
      .slice(0, max)
      .map(([id]) => id),
  );
}
