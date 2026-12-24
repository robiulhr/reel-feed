import { describe, expect, it } from "vitest";
import { adOf, adTag } from "../../src/adtype";
import { feedFilter } from "../../src/rank";
import { applyOp, emptyShared, fromFile, mergeInto, toFile } from "../../src/store";
import type { Dataset, Short } from "../../src/types";

const v = (id: string, ad?: string, lq?: 1 | 2 | 3) =>
  ({ id, ch: 0, t: id, p: Date.now() / 1000, v: 1, k: ["brandads"], ad, lq }) as unknown as Short;

describe("ad types (Famous Brand Ads)", () => {
  it("your fix wins over the refresh's judgement; a guess shows ?", () => {
    expect(adOf(v("a", "funny", 2), { adFix: {} })).toEqual({ ad: "funny", guessed: true });
    expect(adOf(v("a", "funny", 1), { adFix: {} })).toEqual({ ad: "funny", guessed: false }); // only the days were a guess
    expect(adOf(v("a", "funny", 2), { adFix: { a: "story" } })).toEqual({ ad: "story", guessed: false });
    expect(adTag(v("a", "funny", 2), { cats: ["brandads"], adFix: {} })).toBe(" · 😂 Funny ?");
    expect(adTag(v("a", "funny"), { cats: [], adFix: {} })).toBe(""); // not in the topic: no tag
  });
  it("fixes sync: saved, cleared, kept in the cloud file, merged, junk dropped", () => {
    const s = emptyShared();
    applyOp(s, { t: "adFix", id: "a", ad: "story" });
    applyOp(s, { t: "adFix", id: "b", ad: "nonsense" });
    expect(s.adFix).toEqual({ a: "story" });
    expect(fromFile(toFile(s)).adFix).toEqual({ a: "story" });
    expect(fromFile({ ...toFile(s), adFix: { x: "bad", y: "jingle" } } as never).adFix).toEqual({ y: "jingle" });
    const base = emptyShared();
    mergeInto(base, s);
    expect(base.adFix).toEqual({ a: "story" });
    applyOp(s, { t: "adFix", id: "a", ad: "" });
    expect(s.adFix).toEqual({});
  });
  it("the filter works only in the Famous Brand Ads topic", () => {
    const ds = { channels: [{ h: "@x", st: "active" }], videos: [v("1", "funny"), v("2", "story"), v("3")] } as unknown as Dataset;
    const st = {
      win: "all",
      lang: "all",
      cats: ["brandads"],
      hidden: [],
      bad: [],
      catFix: {},
      ad: "funny",
      adFix: { 2: "funny" },
    } as never;
    expect(ds.videos.filter(feedFilter(ds, st)).map((s) => s.id)).toEqual(["1", "2"]);
    const off = { ...(st as object), cats: [] } as never;
    expect(ds.videos.filter(feedFilter(ds, off)).length).toBe(3);
  });
});
