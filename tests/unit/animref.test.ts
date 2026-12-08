import { describe, expect, it } from "vitest";
import { ANIMREF_ID, isBrandRef, setRefOnly } from "../../src/animref";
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
    setRefOnly(false);
    expect(ds.videos.filter(feedFilter(ds, st)).map((s) => s.id)).toEqual(["1", "2"]);
    setRefOnly(true);
  });
});
