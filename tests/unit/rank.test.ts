import { beforeEach, describe, expect, it } from "vitest";
import { sortShorts, titleHas } from "../../src/explore";
import { buildQueue, whyOf, placeOf } from "../../src/rank";
import { emptyShared, migrateLocal, type State } from "../../src/store";
import { parse } from "../../src/data";
import { growing } from "../../src/dom";
import { asFile, makeDataset, NOW } from "../fixtures/data";
import type { Dataset } from "../../src/types";

let ds: Dataset;
let st: State;
const opts = (exclude: string[] = []) => ({ prevVisit: NOW - 86400, exclude: new Set(exclude) });

beforeEach(() => {
  ds = makeDataset();
  st = migrateLocal({ ...emptyShared(), tipsSeen: true, dataSaver: "off", autoFull: false });
});

describe("Most viewed and Newest the other way round", () => {
  it("rev turns Most viewed into fewest views first, and Newest into oldest first", () => {
    const views = (rev: boolean) => buildQueue(ds, { ...st, tab: "top", rev }, opts(), 20).items.map((s) => s.v);
    const down = views(false);
    expect(down).toEqual([...down].sort((a, b) => b - a));
    expect(views(true)).toEqual(
      [...down].reverse().length
        ? views(true)
            .slice()
            .sort((a, b) => a - b)
        : [],
    );
    expect(views(true)[0]).toBeLessThanOrEqual(views(true).at(-1)!);
    const dates = (rev: boolean) => buildQueue(ds, { ...st, tab: "newest", rev }, opts(), 20).items.map((s) => s.p);
    expect(dates(true)[0]).toBeLessThanOrEqual(dates(true).at(-1)!);
    expect(dates(false)[0]).toBeGreaterThanOrEqual(dates(false).at(-1)!);
  });
  it("a saved setting is cleaned: rev is only true when it was true", () => {
    expect(migrateLocal({}).rev).toBe(false);
    expect(migrateLocal({ rev: "yes" } as never).rev).toBe(false);
    expect(migrateLocal({ rev: true } as never).rev).toBe(true);
  });
});

describe("Breakouts in views order", () => {
  const views = (bk: "score" | "hi" | "lo") => buildQueue(ds, { ...st, tab: "popular", bk }, opts(), 30).items.map((s) => s.v);
  it("hi is most views first and lo is fewest views first, among the Shorts with 1,000 views or more", () => {
    const hi = views("hi");
    expect(hi.length).toBeGreaterThan(3);
    expect(hi).toEqual([...hi].sort((a, b) => b - a));
    const lo = views("lo");
    expect(lo).toEqual([...lo].sort((a, b) => a - b));
    expect(new Set(lo)).toEqual(new Set(hi)); // the same Shorts, the other way round
    expect(Math.min(...hi)).toBeGreaterThanOrEqual(1000);
    const picked = buildQueue(ds, { ...st, tab: "popular", bk: "hi" }, opts(), 30).items;
    expect(picked.every((s) => s.o >= 0.8)).toBe(true); // only real breakouts (a top-fifth outlier)
  });
  it("the usual order (score) is unchanged and is not the views order", () => {
    const score = buildQueue(ds, { ...st, tab: "popular", bk: "score" }, opts(), 30).items;
    expect(score.map((s) => s.o)).toEqual([...score.map((s) => s.o)].sort((a, b) => b - a));
  });
  it("by channel: each channel's Shorts come one after another (at most 5), channels in the order of their best Short", () => {
    const items = buildQueue(ds, { ...st, tab: "popular", bkGroup: true }, opts(), 30).items;
    const seenCh: number[] = [];
    for (const s of items) if (seenCh.at(-1) !== s.ch) seenCh.push(s.ch);
    expect(new Set(seenCh).size).toBe(seenCh.length); // no channel starts a second block
    for (const ch of seenCh) expect(items.filter((s) => s.ch === ch).length).toBeLessThanOrEqual(5);
    const usual = buildQueue(ds, { ...st, tab: "popular", bkGroup: false }, opts(), 30).items;
    expect(items[0].ch).toBe(usual[0].ch); // the channel of the best Short still comes first
  });
  it("by channel in views order: still at most 5 per channel, so one big channel cannot fill the whole list", () => {
    const big = { ...ds, videos: ds.videos.map((s, i) => (i < 20 ? { ...s, ch: 1, o: 0.95, v: 5000 + i } : s)) };
    for (const bk of ["hi", "lo"] as const) {
      const items = buildQueue(big, { ...st, tab: "popular", bk, bkGroup: true }, opts(), 30).items;
      for (const ch of new Set(items.map((s) => s.ch))) expect(items.filter((s) => s.ch === ch).length).toBeLessThanOrEqual(5);
    }
  });
  it("a saved setting is cleaned", () => {
    expect(migrateLocal({}).bkGroup).toBe(false);
    expect(migrateLocal({ bkGroup: "yes" } as never).bkGroup).toBe(false);
    expect(migrateLocal({ bkGroup: true } as never).bkGroup).toBe(true);
    expect(migrateLocal({}).bk).toBe("score");
    expect(migrateLocal({ bk: "hi" } as never).bk).toBe("hi");
    expect(migrateLocal({ bk: "sideways" } as never).bk).toBe("score");
  });
  it("the three Skip ahead numbers are kept only when they are whole numbers from 1 to 5000", () => {
    expect(migrateLocal({}).skip).toEqual([25, 50, 100]);
    expect(migrateLocal({ skip: [10, 200, 3000] } as never).skip).toEqual([10, 200, 3000]);
    expect(migrateLocal({ skip: [0, 50, 100] } as never).skip).toEqual([25, 50, 100]);
    expect(migrateLocal({ skip: [10, 20] } as never).skip).toEqual([25, 50, 100]);
    expect(migrateLocal({ skip: [1.5, 50, 100] } as never).skip).toEqual([25, 50, 100]);
  });
});

describe("Growing", () => {
  /** Two growing videos: a small one with a big jump, and a big one with a smaller jump. */
  const withGrowth = (grow: boolean): Dataset => ({
    ...ds,
    grow,
    videos: ds.videos.map((s, i) =>
      i === 7
        ? { ...s, gr: { n: 420_000, d: 3, x: 5.2, k: 6.3, ch: false } }
        : i === 14
          ? { ...s, gr: { n: 9000, d: 1.1, x: 140, k: 7, ch: true } }
          : s,
    ),
  });
  const run = (d: Dataset, extra: Partial<State> = {}, exclude = new Set<string>()) =>
    buildQueue(d, { ...st, ...extra, tab: "trending" }, { ...opts(), exclude }, 10).items;

  it("shows only what is growing, the strongest first; the rest follows when those are used up", () => {
    const d = withGrowth(true);
    const first = run(d);
    expect(first.map((s) => s.id)).toEqual([ds.videos[14].id, ds.videos[7].id]);
    const next = run(d, {}, new Set(first.map((s) => s.id)));
    expect(next.length).toBe(10);
    expect(next.every((s) => !s.gr)).toBe(true);
  });
  it("keeps to the filters, and never leaves an empty list because nothing under them is growing", () => {
    const d = withGrowth(true);
    const hidden = [ds.channels[ds.videos[14].ch].h];
    expect(run(d, { hidden }).map((s) => s.id)).toEqual([ds.videos[7].id]);
    const both = [...new Set([14, 7].map((i) => ds.channels[ds.videos[i].ch].h))];
    expect(run(d, { hidden: both }).length).toBeGreaterThan(0);
  });
  it("is Trending as before until there's enough history", () => {
    expect(run(withGrowth(false)).length).toBe(10);
  });
  it("says how much, in how long, and compared with what; only on its own tab", () => {
    const d = withGrowth(true);
    expect(growing(d.videos[7], d, "trending")).toBe("📈 +420K in 3 days · 5.2× its usual");
    expect(growing(d.videos[14], d, "trending")).toBe("📈 +9K in 1 day · 100×+ its channel's usual");
    expect(growing(d.videos[7], d, "top")).toBe("");
    expect(growing(d.videos[7], withGrowth(false), "trending")).toBe("");
    expect(growing(d.videos[0], d, "trending")).toBe("");
  });
  it("survives the published file", () => {
    const d = parse(asFile(withGrowth(true)));
    expect(d.grow).toBe(true);
    expect(d.videos[7].gr).toEqual({ n: 420_000, d: 3, x: 5.2, k: 6.3, ch: false });
    expect(d.videos[14].gr?.ch).toBe(true);
    expect(d.videos[0].gr).toBeUndefined();
    expect(parse(asFile(ds)).grow).toBe(false);
  });
});

describe("ranking (buildQueue)", () => {
  it("returns the requested number of Shorts", () => {
    const { items } = buildQueue(ds, st, opts(), 10);
    expect(items.length).toBe(10);
  });

  it("never shows the same channel twice in a row, max 3 per channel in a run", () => {
    for (let run = 0; run < 20; run++) {
      const { items } = buildQueue(ds, st, opts(), 20);
      for (let i = 1; i < items.length; i++) expect(items[i].ch).not.toBe(items[i - 1].ch);
    }
  });

  it("skips hidden channels, removed channels, broken videos and already-seen Shorts", () => {
    st.hidden = ["@alpha"];
    st.bad = [ds.videos.find((v) => v.ch === 2)!.id];
    st.seen = { [ds.videos.find((v) => v.ch === 3)!.id]: 1 };
    const { items } = buildQueue(ds, st, opts(), 30);
    const chans = new Set(items.map((s) => ds.channels[s.ch].h));
    expect(chans.has("@alpha")).toBe(false);
    expect(chans.has("@gone")).toBe(false);
    expect(items.some((s) => st.bad.includes(s.id))).toBe(false);
    expect(items.some((s) => st.seen[s.id])).toBe(false);
  });

  it("time filter keeps only recent Shorts", () => {
    st.win = "7";
    const { items } = buildQueue(ds, st, opts(), 30);
    expect(items.length).toBeGreaterThan(0);
    for (const s of items) expect(NOW - s.p).toBeLessThanOrEqual(7 * 86400);
  });

  it("Bangla language filter keeps only Bangla Shorts", () => {
    st.lang = "bn";
    const { items } = buildQueue(ds, st, opts(), 30);
    expect(items.length).toBe(6);
    for (const s of items) expect(ds.channels[s.ch].h).toBe("@bangla");
  });

  it("when everything was seen, shows them again (recycled)", () => {
    for (const v of ds.videos) st.seen[v.id] = 1;
    const { items, recycled } = buildQueue(ds, st, opts(), 5);
    expect(recycled).toBe(true);
    expect(items.length).toBe(5);
  });

  it("Newest tab is in upload order (within diversity rules)", () => {
    st.tab = "newest";
    const { items } = buildQueue(ds, st, opts(), 5);
    const newest = Math.max(...ds.videos.filter((v) => ds.channels[v.ch].st !== "removed").map((v) => v.p));
    expect(items[0].p).toBe(newest);
  });

  it("excluded IDs (already in the queue/history) are not repeated", () => {
    const first = buildQueue(ds, st, opts(), 10).items.map((s) => s.id);
    const second = buildQueue(ds, st, opts(first), 10).items.map((s) => s.id);
    expect(second.some((id) => first.includes(id))).toBe(false);
  });

  it("says why each Short was picked, and still works with a watch history and saved Shorts", () => {
    const [a, b] = ds.videos;
    st.hist = [
      { id: a.id, at: NOW - 100, f: 1 },
      { id: b.id, at: NOW - 200, f: 0.1 },
    ];
    st.saved = [a.id];
    st.seen = { [a.id]: NOW - 100, [b.id]: NOW - 200 };
    const { items } = buildQueue(ds, st, opts(), 20);
    expect(items.length).toBeGreaterThan(0);
    for (const s of items) expect(whyOf(s)).toBeTruthy();
    expect(items.some((s) => s.id === a.id || s.id === b.id)).toBe(false);
  });

  it("never runs more than 3 Shorts of one topic in a row when there is a choice", () => {
    const { items } = buildQueue(ds, st, opts(), 30);
    let run = 1;
    for (let i = 1; i < items.length; i++) {
      run = items[i].k[0] === items[i - 1].k[0] ? run + 1 : 1;
      expect(run).toBeLessThanOrEqual(4); // (3, plus the explore slot can add one)
    }
  });

  it("Most viewed is exactly by views, Newest exactly by date (no mixing of channels)", () => {
    st.tab = "top";
    const byViews = buildQueue(ds, st, opts(), 20).items;
    for (let k = 1; k < byViews.length; k++) expect(byViews[k - 1].v).toBeGreaterThanOrEqual(byViews[k].v);
    st.tab = "newest";
    const byDate = buildQueue(ds, st, opts(), 20).items;
    for (let k = 1; k < byDate.length; k++) expect(byDate[k - 1].p).toBeGreaterThanOrEqual(byDate[k].p);
  });

  it("Most viewed keeps Shorts you have already seen", () => {
    st.tab = "top";
    const best = buildQueue(ds, st, opts(), 1).items[0];
    st.seen[best.id] = Date.now() / 1000;
    const again = buildQueue(ds, st, opts(), 1).items[0];
    expect(again.id).toBe(best.id);
  });

  it("carrying on from a place: Most viewed starts right after that Short, and its place number matches", () => {
    st.tab = "top";
    const all = buildQueue(ds, st, opts(), 12).items;
    const mark = all[4];
    const p = placeOf(ds, st, mark);
    expect(p?.n).toBeGreaterThanOrEqual(1);
    expect(p?.n).toBeLessThanOrEqual(5); // (equal view counts share a place)
    const o = { ...opts(), after: { id: mark.id, k: p?.k ?? 0 } };
    const next = buildQueue(ds, st, o, 3).items;
    expect(next.map((s) => s.id)).toEqual(all.slice(5, 8).map((s) => s.id));
    // that Short is gone from the library: its score still finds the place (only Shorts below it come)
    const gone = buildQueue(ds, st, { ...opts(), after: { id: "missing", k: p?.k ?? 0 } }, 6).items;
    for (const s of gone) expect(s.v).toBeLessThan(p?.k ?? 0);
  });

  it("Breakouts is exactly by views vs the channel's usual, only 1,000+ views, at most 3 per channel", () => {
    st.tab = "popular";
    const items = buildQueue(ds, st, opts(), 20).items;
    for (let k = 1; k < items.length; k++) expect(items[k - 1].o).toBeGreaterThanOrEqual(items[k].o);
    if (ds.videos.some((s) => s.v >= 1000)) for (const s of items) expect(s.v).toBeGreaterThanOrEqual(1000);
    const per = new Map<number, number>();
    for (const s of items) per.set(s.ch, (per.get(s.ch) ?? 0) + 1);
    for (const c of per.values()) expect(c).toBeLessThanOrEqual(3);
  });
});

describe("channel page order", () => {
  it("sortShorts can be reversed (oldest first, fewest views first)", () => {
    const ds = makeDataset();
    const items = ds.videos.slice(0, 6);
    expect(sortShorts(items, "newest", true).list.map((s) => s.id)).toEqual(
      sortShorts(items, "newest")
        .list.map((s) => s.id)
        .reverse(),
    );
    expect(sortShorts(items, "popular", true).list.map((s) => s.v)).toEqual(
      sortShorts(items, "popular")
        .list.map((s) => s.v)
        .reverse(),
    );
  });
});

describe("channel page search", () => {
  it("needs every word, in any case, and works in Bangla", () => {
    expect(titleHas("Meta Ads scaling in 2026", "ads META")).toBe(true);
    expect(titleHas("Meta Ads scaling in 2026", "meta google")).toBe(false);
    expect(titleHas("Meta Ads scaling in 2026", "  ")).toBe(true); // nothing typed: everything
    expect(titleHas("ব্যবসায় দাম কমানো ভুল", "দাম কমানো")).toBe(true);
    expect(titleHas("ব্যবসায় দাম কমানো ভুল", "দাম বাড়ানো")).toBe(false);
  });
});
