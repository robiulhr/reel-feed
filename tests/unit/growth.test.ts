import { describe, expect, it } from "vitest";
import { type Counted, growState, growthOf, growthRow, remember, toWatch } from "../../scripts/growth";

const DAY = 86400;
const NOW = 1_800_000_000;
/** A video read again and again: `views(day)` is its count that many days after the first look. */
function follow(ageAtStart: number, days: number, every: number, views: (day: number) => number): Counted {
  const start = NOW - days * DAY;
  let v: Counted | undefined;
  for (let i = 0; i <= Math.round(days / every); i++) {
    const now = Math.round(start + i * every * DAY);
    v = { p: start - ageAtStart * DAY, v: Math.round(views(i * every)), s: now, g: remember(v, now) };
  }
  return v as Counted;
}

describe("earlier view counts", () => {
  it("a new video read every 4 hours keeps a handful, about a day apart", () => {
    const g = follow(0, 10, 1 / 6, (d) => d * 1000).g ?? [];
    expect(g.length).toBeGreaterThan(2);
    expect(g.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < g.length; i++) expect(g[i][0] - g[i - 1][0]).toBeGreaterThanOrEqual(20 * 3600);
  });
  it("nothing older than 28 days is kept (YouTube's rule)", () => {
    expect(remember({ p: 0, v: 5, s: NOW - 29 * DAY, g: [[NOW - 40 * DAY, 1]] }, NOW)).toBeUndefined();
    expect(remember(undefined, NOW)).toBeUndefined();
  });
  it("an older video read weekly keeps the count of last week", () => {
    expect(follow(200, 21, 7, (d) => 1000 + d).g).toEqual([[NOW - 7 * DAY, 1014]]);
  });
});

describe("growing", () => {
  it("an old video that takes off again: how much, in how long, and how unusual", () => {
    const g = growthOf(
      follow(100, 7, 1, (d) => 1_000_000 + Math.max(0, d - 4) * 100_000),
      1,
      NOW,
    );
    expect(g).toMatchObject({ gain: 300_000, days: 3, fresh: false });
    expect(g?.x).toBeCloseTo(100_000 / (1_000_000 / 104), 1);
  });
  it("a big video gone quiet isn't growing, nor is a jump from 10 to 100 views", () => {
    const quiet = follow(30, 7, 1, (d) => 3_000_000 + d * 2000);
    const tiny = follow(30, 7, 1, (d) => (d > 5 ? 100 : 10));
    expect(growthOf(quiet, 1, NOW)).toBeNull();
    expect(growthOf(tiny, 1, NOW)).toBeNull();
  });
  it("a new video is compared with what its channel usually gets", () => {
    const v = follow(0, 2, 1 / 6, (d) => d * 10_000);
    expect(growthOf(v, 1_000_000, NOW)).toBeNull(); // ordinary for this channel
    const g = growthOf(v, 7000, NOW);
    expect(g?.fresh).toBe(true);
    expect(g?.x).toBeCloseTo(10, 0);
  });
  it("needs about a day of history, and numbers that aren't old", () => {
    const short = follow(100, 0.5, 1 / 6, (d) => d * 1e6);
    expect(growthOf(short, 1, NOW)).toBeNull();
    const v = follow(100, 7, 7, (d) => 1000 + d * 1e5);
    expect(growthOf(v, 1, NOW)).not.toBeNull();
    expect(growthOf(v, 1, NOW + 5 * DAY)).toBeNull();
  });
  it("fewer views (a correction by YouTube) is no growth", () => {
    const less = follow(100, 7, 1, (d) => 1e6 - d * 1e4);
    expect(growthOf(less, 1, NOW)).toBeNull();
  });
  it("what the app gets: views, days, times its usual, score, and whether that's its channel's", () => {
    expect(growthRow({ gain: 5, days: 2.96, x: 5.21, fresh: false, score: 6.123 })).toEqual([5, 3, 5.2, 6.12]);
    expect(growthRow({ gain: 5, days: 1, x: 2, fresh: true, score: 6 })).toEqual([5, 1, 2, 6, 1]);
  });
  it("takes Trending's place after a week with enough to show, and stays", () => {
    const a = growState(undefined, 900, NOW);
    expect(a).toEqual({ since: NOW, on: false });
    expect(growState(a, 900, NOW + 6 * DAY).on).toBe(false);
    expect(growState(a, 3, NOW + 8 * DAY).on).toBe(false);
    const on = growState(a, 60, NOW + 8 * DAY);
    expect(on).toEqual({ since: NOW, on: true });
    expect(growState(on, 0, NOW + 9 * DAY).on).toBe(true);
  });
  it("rising older videos are watched daily: the strongest first, and never more than the limit", () => {
    const up = (n: number) => follow(200, 7, 7, (d) => 10_000 + d * n);
    const all: [string, Counted][] = [
      ["quiet", up(1)],
      ["fast", up(50_000)],
      ["some", up(2000)],
      ["new", follow(0, 2, 1, (d) => d * 1e6)],
      ["read daily anyway", follow(30, 7, 1, (d) => 10_000 + d * 1e6)],
    ];
    expect([...toWatch(all, 60 * DAY, 9)]).toEqual(["fast", "some"]);
    expect([...toWatch(all, 60 * DAY, 1)]).toEqual(["fast"]);
  });
});
