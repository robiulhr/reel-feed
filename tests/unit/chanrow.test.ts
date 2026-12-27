import { afterEach, describe, expect, it } from "vitest";
import { chanPick } from "../../src/chanpick";
import { orderChannels } from "../../src/chanorder";
import { feedFilter } from "../../src/rank";
import { resumable, resumeKey } from "../../src/resume";
import { migrateLocal } from "../../src/store";
import type { Short } from "../../src/types";
import { makeDataset } from "../fixtures/data";

afterEach(() => {
  chanPick.on = [];
});
const views = (s: Short) => s.v;

describe("Home's channel row", () => {
  it("Most viewed: the channel of the most viewed Short comes first, every channel once", () => {
    const ds = makeDataset();
    const passes = feedFilter(ds, migrateLocal({}));
    const items = ds.videos.filter(passes).sort((a, b) => b.v - a.v);
    const want = [...new Set(items.map((s) => ds.channels[s.ch].h))];
    expect(orderChannels([{ ds, items, passes }], views).map((c) => c.h)).toEqual(want);
    // the same when only the first few are picked so far: the rest follow by their best video
    expect(orderChannels([{ ds, items: items.slice(0, 2), passes }], views).map((c) => c.h)).toEqual(want);
  });

  it("only channels with something under the filters; hidden and removed ones never", () => {
    const ds = makeDataset();
    const one = ds.videos[0];
    one.v = 9_000_000;
    const passes = feedFilter(ds, { ...migrateLocal({}), minV: 5_000_000 });
    expect(orderChannels([{ ds, items: [], passes }], views).map((c) => c.h)).toEqual([ds.channels[one.ch].h]);
    const hidden = feedFilter(ds, { ...migrateLocal({}), hidden: ["@alpha"] });
    const hs = orderChannels([{ ds, items: [], passes: hidden }], views).map((c) => c.h);
    expect(hs).not.toContain("@alpha");
    expect(hs).not.toContain("@gone");
  });

  it("Shorts and long videos take turns, the first Short's channel first", () => {
    const ds = makeDataset();
    const passes = () => false;
    const of = (h: string) => ds.videos.find((s) => ds.channels[s.ch].h === h)!;
    const shorts = { ds, items: [of("@ads"), of("@books")], passes };
    const long = { ds, items: [of("@founder"), of("@ads")], passes };
    expect(orderChannels([shorts, long], views).map((c) => c.h)).toEqual(["@ads", "@founder", "@books"]);
  });

  it("picked channels are one more filter, on top of the others", () => {
    const ds = makeDataset();
    const st = migrateLocal({});
    const handles = (f: (s: Short) => boolean) => [...new Set(ds.videos.filter(f).map((s) => ds.channels[s.ch].h))].sort();
    chanPick.on = ["@ads", "@books"];
    expect(handles(feedFilter(ds, st))).toEqual(["@ads", "@books"]);
    const min = Math.max(...ds.videos.filter((s) => ds.channels[s.ch].h === "@ads").map(views));
    const got = ds.videos.filter(feedFilter(ds, { ...st, minV: min }));
    expect(got.length).toBeGreaterThan(0);
    expect(got.every((s) => s.v >= min && ["@ads", "@books"].includes(ds.channels[s.ch].h))).toBe(true);
    expect(handles(feedFilter(ds, st, [])).length).toBeGreaterThan(2); // the row itself still offers every channel
  });

  it("the place in Most viewed is not used, moved or lost while channels are picked", () => {
    const st = { ...migrateLocal({}), tab: "top" as const, rev: false };
    const key = resumeKey(st);
    expect(resumable(st)).toBe(true);
    chanPick.on = ["@ads"];
    expect(resumable(st)).toBe(false);
    expect(resumeKey(st)).not.toBe(key);
  });
});
