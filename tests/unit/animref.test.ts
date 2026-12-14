import { describe, expect, it, vi } from "vitest";
import {
  ANIMREF_ID,
  formatOf,
  isBrandRef,
  isRefChannel,
  loadRef,
  nextFormat,
  refTest,
  setRefFormat,
  setRefMode,
  setRefRegion,
} from "../../src/animref";
import { feedFilter } from "../../src/rank";
import type { Dataset, Short } from "../../src/types";

const v = (id: string, t: string, k: Short["k"] = ["facts"], g = true): Short =>
  ({ id, ch: 0, t, p: 0, v: 0, l: 0, c: 0, o: 0, e: 0, tr: 0, r: 0, k, lg: "en", g }) as Short;

describe("Animated Video References", () => {
  it("marks videos about brands, marketing, sales and sales psychology", () => {
    for (const t of [
      "How Nike became the biggest sports brand",
      "The psychology behind ₹99 pricing",
      "Why Apple stores are built this way",
      "Sales trick every shop owner uses",
      "Coca-Cola's secret marketing strategy",
    ])
      expect(isBrandRef(v("a", t), ["facts"]), t).toBe(true);
  });
  it("leaves out facts that have nothing to do with it", () => {
    for (const t of ["Why is the sky blue", "The deepest hole ever dug", "Octopus have three hearts"])
      expect(isBrandRef(v("a", t), ["facts"]), t).toBe(false);
  });
  it("trusts the app's own category when it was not just a guess", () => {
    expect(isBrandRef(v("a", "Quiet reason", ["marketing"], false), ["marketing"])).toBe(true);
    expect(isBrandRef(v("a", "Quiet reason", ["marketing"], true), ["marketing"])).toBe(false);
  });
  it("the list feed keeps only those videos when the switch is on (and every one when off)", () => {
    const ds = {
      channels: [{ h: "@zackdfilms", st: "active" }],
      videos: [v("1", "How Nike won"), v("2", "The deepest hole")],
    } as unknown as Dataset;
    const st = {
      win: "all",
      lang: "all",
      cats: [],
      hidden: [],
      bad: [],
      catFix: {},
      list: ANIMREF_ID,
      lists: [{ id: ANIMREF_ID, name: "x", icon: "x", ch: ["@zackdfilms"] }],
    } as never;
    expect(ds.videos.filter(feedFilter(ds, st)).map((s) => s.id)).toEqual(["1"]);
    setRefMode(0);
    expect(ds.videos.filter(feedFilter(ds, st)).map((s) => s.id)).toEqual(["1", "2"]);
    setRefMode(1);
  });

  it("uses the judged file: modes and regions", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({ s: "a b c e", e: "d", r: { I: "a d", B: "", A: "b", W: "c" } }),
    }));
    expect(await loadRef("/")).toBe(true);
    const ds = {
      channels: [{ h: "@zackdfilms", st: "active" }],
      videos: ["a", "b", "c", "d", "e", "x"].map((id) => v(id, "title")),
    } as unknown as Dataset;
    const st = {
      win: "all",
      lang: "all",
      cats: [],
      hidden: [],
      bad: [],
      catFix: {},
      list: ANIMREF_ID,
      lists: [{ id: ANIMREF_ID, name: "x", icon: "x", ch: ["@zackdfilms"] }],
    } as never;
    const ids = () => ds.videos.filter(feedFilter(ds, st)).map((s) => s.id);
    setRefMode(1);
    setRefRegion("");
    expect(ids()).toEqual(["a", "b", "c", "e"]); // brand, marketing and sales
    setRefMode(2);
    expect(ids()).toEqual(["a", "b", "c", "d", "e"]); // plus business
    setRefMode(0);
    expect(ids()).toEqual(["a", "b", "c", "d", "e", "x"]); // everything
    setRefMode(1);
    setRefRegion("I");
    expect(ids()).toEqual(["a"]);
    setRefRegion("asia");
    expect(ids()).toEqual(["a", "b"]);
    setRefRegion("B");
    expect(ids()).toEqual([]);
    setRefRegion("W");
    expect(ids()).toEqual(["c"]); // outside Asia
    setRefRegion("G");
    expect(ids()).toEqual(["e"]); // no country
    setRefRegion("");
    vi.unstubAllGlobals();
  });
});

describe("Animated Video References: format (animated, talking head, other)", () => {
  it("knows how each channel makes its videos (handle case and the @ do not matter)", () => {
    expect(formatOf("@zackdfilms")).toBe("A");
    expect(formatOf("@NYKentertain")).toBe("A");
    expect(formatOf("@DannoDraws")).toBe("A");
    expect(formatOf("@Business.Heroes")).toBe("O");
    expect(formatOf("@DRshorts")).toBe("O");
    expect(formatOf("@professorofai.official")).toBe("A");
    expect(formatOf("@ProfessorOfHow")).toBe("A");
    expect(formatOf("@CuriousWolff")).toBe("O");
    expect(formatOf("@LiveHindiFacts")).toBe("O");
    expect(formatOf("@StoryBinder1")).toBe("O");
    expect(formatOf("@Shosial")).toBe("T");
    expect(formatOf("@Own-WayShorts")).toBe("T");
    expect(formatOf("@KuldeepSinghaniaShorts")).toBe("T");
    expect(formatOf("@pranjalkamra")).toBe("T");
  });
  it("the switch goes all formats, animated, talking head, other, and round again", () => {
    expect(nextFormat("")).toBe("A");
    expect(nextFormat("A")).toBe("T");
    expect(nextFormat("T")).toBe("O");
    expect(nextFormat("O")).toBe("");
  });
  it("keeps only the videos of channels with that format; all formats is no test", () => {
    expect(refTest(0, "", "")).toBeUndefined();
    const anim = refTest(0, "", "A")!;
    const head = refTest(0, "", "T")!;
    const other = refTest(0, "", "O")!;
    const s = v("a", "How Nike won");
    expect(anim(s, ["facts"], "@zackdfilms")).toBe(true);
    expect(anim(s, ["facts"], "@pranjalkamra")).toBe(false);
    expect(head(s, ["facts"], "@pranjalkamra")).toBe(true);
    expect(head(s, ["facts"], "@Business.Heroes")).toBe(false);
    expect(other(s, ["facts"], "@Business.Heroes")).toBe(true);
    expect(other(s, ["facts"], "@zackdfilms")).toBe(false);
  });
  it("works in the list feed", () => {
    const ds = {
      channels: [
        { h: "@zackdfilms", st: "active" },
        { h: "@pranjalkamra", st: "active" },
      ],
      videos: [
        { ...v("1", "How Nike won"), ch: 0 },
        { ...v("2", "The deepest hole"), ch: 0 },
        { ...v("3", "How Nike won"), ch: 1 },
      ],
    } as unknown as Dataset;
    const st = {
      win: "all",
      lang: "all",
      cats: [],
      hidden: [],
      bad: [],
      catFix: {},
      list: ANIMREF_ID,
      lists: [{ id: ANIMREF_ID, name: "x", icon: "x", ch: ["@zackdfilms", "@pranjalkamra"] }],
    } as never;
    setRefMode(0);
    setRefFormat("A");
    expect(ds.videos.filter(feedFilter(ds, st)).map((s) => s.id)).toEqual(["1", "2"]);
    setRefFormat("T");
    expect(ds.videos.filter(feedFilter(ds, st)).map((s) => s.id)).toEqual(["3"]);
    setRefFormat("");
    setRefMode(1);
  });
});

describe("Animated Video References on a channel page", () => {
  it("only the channels whose videos were judged get the brand chip (handle case does not matter)", () => {
    expect(isRefChannel("@zackdfilms")).toBe(true);
    expect(isRefChannel("@ZackDFilms")).toBe(true);
    expect(isRefChannel("@Afrozz06")).toBe(true);
    expect(isRefChannel("@alpha")).toBe(false);
  });
  it("a page can pick its own mode: all videos is no test, brand & marketing keeps the brand ones", () => {
    expect(refTest(0, "")).toBeUndefined();
    const only = refTest(1, "")!;
    expect(only(v("a", "How Nike won"), ["facts"])).toBe(true);
    expect(only(v("x", "The deepest hole"), ["facts"])).toBe(false);
  });
});

describe("Animated Video References: the list on a device", () => {
  it("is made once with every channel, and channels added later are put in once", async () => {
    localStorage.clear();
    const { seedAnimRef, listById } = await import("../../src/lists");
    const { ANIMREF_CHANNELS, ANIMREF_MORE } = await import("../../src/animref");
    const { act } = await import("../../src/store");
    seedAnimRef();
    const all = [...ANIMREF_CHANNELS, ...ANIMREF_MORE].map((h) => h.toLowerCase());
    expect(listById(ANIMREF_ID)?.ch.map((h) => h.toLowerCase())).toEqual(all);
    act({ t: "listRemove", id: ANIMREF_ID, h: ANIMREF_MORE[0] }, { quiet: true });
    seedAnimRef(); // a channel you took out stays out
    expect(listById(ANIMREF_ID)?.ch.length).toBe(all.length - 1);
  });
  it("tops up a device that had the first four", async () => {
    localStorage.clear();
    localStorage.setItem("ecomgy-reel-feed.seeded", JSON.stringify([ANIMREF_ID]));
    const { seedAnimRef, listById } = await import("../../src/lists");
    const { ANIMREF_MORE } = await import("../../src/animref");
    const { act } = await import("../../src/store");
    for (const h of ANIMREF_MORE) act({ t: "listRemove", id: ANIMREF_ID, h }, { quiet: true });
    seedAnimRef();
    expect(listById(ANIMREF_ID)?.ch.length).toBeGreaterThanOrEqual(ANIMREF_MORE.length + 4);
  });
});
