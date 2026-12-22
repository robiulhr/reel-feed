import { beforeEach, describe, expect, it } from "vitest";
import { applyManual, pageRatios } from "../../src/fbdata";
import { buildQueue, feedFilter } from "../../src/rank";
import { emptyShared, migrateLocal, sizeOf, type ManualVideo, type State } from "../../src/store";
import { makeDataset, NOW } from "../fixtures/data";
import type { Dataset } from "../../src/types";

const vid = (id: string, by: string, v: number): ManualVideo =>
  ({
    id,
    url: `https://www.facebook.com/reel/${id}/`,
    t: `fb ${id}`,
    note: "",
    by,
    cats: [],
    lists: [],
    lg: "en",
    at: NOW - 86400,
    v,
    l: 0,
  }) as ManualVideo;

let ds: Dataset;
let st: State;
beforeEach(() => {
  ds = makeDataset();
  st = migrateLocal({ ...emptyShared(), tipsSeen: true, dataSaver: "off", autoFull: false });
});

describe("Shorts source filter (All / YouTube / Facebook)", () => {
  it("a saved state without it gets All, and a bad value is fixed", () => {
    expect(st.src).toBe("all");
    expect(migrateLocal({ ...st, src: "nope" } as never).src).toBe("all");
    expect(migrateLocal({ ...st, src: "fb" } as never).src).toBe("fb");
  });

  it("YouTube keeps only YouTube Shorts, Facebook only added Facebook videos, All both", () => {
    const manual = [vid("1001", "fb:a", 5000), vid("1002", "fb:a", 9000)];
    applyManual(ds, { manual, fbPages: [] });
    const count = (src: "all" | "yt" | "fb") => ds.videos.filter(feedFilter(ds, { ...st, src })).length;
    const all = count("all");
    expect(count("fb")).toBe(2);
    expect(count("yt")).toBe(all - 2);
    expect(count("yt") + count("fb")).toBe(all);
  });

  it("long videos (they have a length) are never touched by it", () => {
    const long = { ...ds.videos[0], d: 600 };
    expect(feedFilter(ds, { ...st, src: "fb" })(long)).toBe(true);
    expect(feedFilter(ds, { ...st, src: "yt" })(long)).toBe(true);
  });

  it("the feed lists only the chosen source", () => {
    applyManual(ds, { manual: [vid("1001", "fb:a", 5000), vid("1002", "fb:a", 9000)], fbPages: [] });
    st.src = "fb";
    st.tab = "top";
    const items = buildQueue(ds, st, { prevVisit: NOW, exclude: new Set() }, 10).items;
    expect(items.length).toBe(2);
    expect(items.every((s) => !!s.fb)).toBe(true);
    expect(items[0].v).toBeGreaterThanOrEqual(items[1].v);
  });
});

describe("YouTube channel size (Small / Medium / Big)", () => {
  it("splits at 50K and 500K subscribers; an unknown count is Small", () => {
    expect([0, 49_999, 50_000, 499_999, 500_000, 29_900_000].map((n) => sizeOf(n))).toEqual(["s", "s", "m", "m", "b", "b"]);
    expect(sizeOf(undefined)).toBe("s");
  });

  it("a saved state without it gets all three; bad values are dropped; it never ends up empty", () => {
    expect(st.size).toEqual(["s", "m", "b"]);
    expect(migrateLocal({ ...st, size: ["b", "x", "s"] } as never).size).toEqual(["s", "b"]);
    expect(migrateLocal({ ...st, size: [] } as never).size).toEqual(["s", "m", "b"]);
    expect(migrateLocal({ ...st, size: "m" } as never).size).toEqual(["s", "m", "b"]);
  });

  it("keeps only videos from channels of the picked sizes, Facebook videos stay in, and with Facebook picked it is not used", () => {
    applyManual(ds, { manual: [vid("1001", "fb:a", 5000)], fbPages: [] });
    const sizeOfVideo = (s: (typeof ds.videos)[number]) => sizeOf(ds.channels[s.ch].subs);
    const count = (size: State["size"], src: State["src"] = "all") => ds.videos.filter(feedFilter(ds, { ...st, size, src }));
    const all = count(["s", "m", "b"]).length;
    const parts = (["s", "m", "b"] as const).map((k) => count([k]).filter((s) => !s.fb));
    for (const [i, k] of (["s", "m", "b"] as const).entries()) expect(parts[i].every((s) => sizeOfVideo(s) === k)).toBe(true);
    expect(parts.reduce((n, p) => n + p.length, 0) + 1).toBe(all);
    expect(count(["b"]).some((s) => s.fb)).toBe(true);
    expect(count(["b"], "fb").length).toBe(count(["s", "m", "b"], "fb").length);
  });
});

describe("Facebook 'better than the page usually gets'", () => {
  it("is the log of views over the page's median once the page has enough videos with views", () => {
    const m = [100, 200, 300, 400, 500, 900].map((v, i) => vid(`20${i}`, "fb:p", v)); // median 350
    const r = pageRatios(m);
    expect(r(m[5])).toBeCloseTo(Math.log(901 / 351), 5);
    expect(r(m[0])).toBeLessThan(0);
    expect(r(m[5])).toBeGreaterThan(r(m[2]));
  });

  it("stays at the neutral 0.5 for a small page, a video with no views, or one with no page", () => {
    const few = [vid("301", "fb:q", 100), vid("302", "fb:q", 900)];
    expect(pageRatios(few)(few[1])).toBe(0.5);
    const many = [1, 2, 3, 4, 5].map((i) => vid(`40${i}`, "fb:r", i * 100));
    const none = vid("499", "fb:r", 0);
    expect(pageRatios([...many, none])(none)).toBe(0.5);
    const loose = [1, 2, 3, 4, 5, 6].map((i) => vid(`50${i}`, "", i * 100));
    expect(pageRatios(loose)(loose[5])).toBe(0.5);
  });
});

describe("extension: checking saved Facebook views", () => {
  it("only a plain '#views=<video>:<number>' is accepted", async () => {
    const { viewsOf } = await import("../../src/viewsupdate");
    expect(viewsOf("#views=1886096802748778:1200000")).toEqual([{ id: "1886096802748778", n: 1200000 }]);
    expect(viewsOf("#views=1886096802748778:1200000,1141407915517139:65000")).toEqual([
      { id: "1886096802748778", n: 1200000 },
      { id: "1141407915517139", n: 65000 },
    ]);
    for (const bad of [
      "#views=1886096802748778:0",
      "#views=12:500",
      "#views=1886096802748778:12000000000",
      "#views=1886096802748778:1e6",
      "#views=abc:5",
      "#add=1886096802748778",
      "#views=1886096802748778:5&x=1",
      "#views=1886096802748778:5,12:9", // one bad pair: nothing is used
      "#views=1886096802748778:5,",
    ])
      expect(viewsOf(bad)).toEqual([]);
  });

  it("lists the reels with no views saved or more reactions than views, most reactions first", async () => {
    const { suspiciousViews } = await import("../../src/viewsupdate");
    const m = [
      { id: "1", t: "ok", v: 5000, l: 100 },
      { id: "2", t: "low", v: 1000, l: 28000 },
      { id: "3", t: "none", v: 0, l: 500 },
      { id: "4", t: "nothing known", v: 0, l: 0 },
    ];
    expect(suspiciousViews(m).map((x) => x.id)).toEqual(["2", "3", "4"]);
    expect(suspiciousViews(m, 1).map((x) => x.id)).toEqual(["2"]);
  });
});
