import { describe, expect, it } from "vitest";
import { DAYS, dayTest, hotDays, inCal, isAbout, nextOf, spans, today0 } from "../../src/calendar";
import { parse } from "../../src/data";
import type { Short } from "../../src/types";

const day = (id: string) => DAYS.find((d) => d.id === id)!;
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime();
const v = (t: string, y: number, m: number, d: number) => ({ id: t, t, p: at(y, m, d) / 1000 }) as Short;

describe("special days: dates", () => {
  it("fixed, rule-based and moon-based dates", () => {
    expect(spans(day("victory"), 2026)).toEqual([[at(2026, 12, 16), at(2026, 12, 16)]]);
    expect(spans(day("mom"), 2027)[0][0]).toBe(at(2027, 5, 9)); // 2nd Sunday of May
    expect(spans(day("bf"), 2026)[0][0]).toBe(at(2026, 11, 27)); // day after Thanksgiving
    expect(spans(day("ramadan"), 2027)[0]).toEqual([at(2027, 2, 9), at(2027, 3, 10)]);
    expect(spans(day("meraj"), 2027).length).toBe(2); // twice in 2027 (moon year is shorter)
  });
  it("next time a day comes, and every Friday", () => {
    const t0 = today0(at(2026, 12, 22)); // a Tuesday
    expect(nextOf(day("ny"), t0)![0]).toBe(at(2027, 1, 1));
    expect(nextOf(day("victory"), t0)![0]).toBe(at(2027, 12, 16));
    expect(nextOf(day("fri"), t0)![0]).toBe(at(2026, 12, 25));
  });
  it("highlights only major days whose preparing time has started", () => {
    const ids = hotDays(today0(at(2026, 12, 22))).map((x) => x.d.id);
    expect(ids).toContain("ny"); // 10 days, prepare 14 ahead
    expect(ids).not.toContain("xmas"); // a normal day: not highlighted
    expect(ids).not.toContain("barat"); // 33 days away
    expect(hotDays(today0(at(2027, 1, 13))).map((x) => x.d.id)).toContain("ramadan"); // 4 weeks before
  });
});

describe("special days: matching", () => {
  it("whole words in English and Bangla, hashtags, Bangla endings", () => {
    expect(isAbout(day("victory"), v("বিজয় দিবস স্পেশাল অফার", 2025, 3, 1))).toBe(true);
    expect(isAbout(day("eida"), v("কোরবানির গরু কেনার টিপস", 2025, 1, 1))).toBe(true);
    expect(isAbout(day("eidf"), v("Sale for #EidUlFitr", 2025, 9, 1))).toBe(true);
    expect(isAbout(day("mom"), v("Mother's Day gift ideas", 2025, 9, 1))).toBe(true);
    expect(isAbout(day("bf"), v("Black-Friday deals", 2025, 9, 1))).toBe(true);
    expect(isAbout(day("eidf"), v("Reid Hoffman on startups", 2025, 3, 20))).toBe(false);
    expect(isAbout(day("holi"), v("Holiday marketing ideas", 2025, 3, 10))).toBe(false);
    expect(isAbout(day("fri"), v("Black Friday sale", 2025, 11, 1))).toBe(false);
  });
  it("a generic word like Eid counts only near that Eid", () => {
    expect(isAbout(day("eidf"), v("Eid offer for your shop", 2025, 3, 10))).toBe(true);
    expect(isAbout(day("eida"), v("Eid offer for your shop", 2025, 3, 10))).toBe(false);
    expect(isAbout(day("eida"), v("ঈদের অফার", 2025, 5, 20))).toBe(true);
  });
  it("Last year's: about the day and posted in the weeks before a past one", () => {
    const test = dayTest(["victory"], true);
    expect(test(v("Victory Day ad ideas", 2025, 12, 1))).toBe(true);
    expect(test(v("Victory Day ad ideas", 2025, 6, 1))).toBe(false); // about it, but not in its season
    expect(test(v("Black Friday", 2025, 12, 1))).toBe(false);
  });
});

describe("special days: the brand calendar", () => {
  const t0 = today0(at(2026, 12, 22));
  it("sale days and seasons are brand-only; Eid is in both", () => {
    expect(inCal(day("bf"))).toBe(false);
    expect(inCal(day("bf"), "")).toBe(true);
    expect(inCal(day("eidf"))).toBe(true);
    expect(inCal(day("eidf"), "cloth")).toBe(true);
    expect(inCal(day("ekushe"), "")).toBe(false);
    expect(spans(day("sbs"), 2026)[0][0]).toBe(at(2026, 11, 28));
  });
  it("highlights by product type, seasons on now included", () => {
    const cloth = hotDays(t0, "cloth").map((x) => x.d.id);
    expect(cloth).toContain("winter"); // 15 Nov to 15 Feb: on now
    expect(cloth).toContain("yearend");
    expect(cloth).not.toContain("pitha");
    expect(hotDays(t0, "food").map((x) => x.d.id)).toContain("pitha");
    expect(hotDays(t0).map((x) => x.d.id)).not.toContain("winter"); // not in the global calendar
  });
  it("season words", () => {
    expect(isAbout(day("winter"), v("Winter collection 2026 is here", 2026, 11, 20))).toBe(true);
    expect(isAbout(day("pitha"), v("শীতের পিঠা বানানোর রেসিপি", 2026, 12, 10))).toBe(true);
    expect(isAbout(day("mango"), v("Mango marketing in July", 2026, 2, 1))).toBe(false); // generic word, far from the season
  });
});

describe("special days: Facebook videos", () => {
  it("only the added date is known: no date check", () => {
    const s = { ...v("New year campaign ideas", 2026, 8, 1), fb: { url: "", note: "", lists: [], by: "" } };
    expect(isAbout(day("ny"), s)).toBe(true);
    expect(dayTest(["ny"], true, today0(at(2026, 12, 22)))(s)).toBe(true);
    expect(isAbout(day("ny"), v("New year campaign ideas", 2026, 8, 1))).toBe(false); // YouTube: posted in August
  });
});

describe("special days: judged at the data refresh", () => {
  it("the refresh's days win over the words, both ways", () => {
    const party = { ...v("Our team's night out 🎉", 2026, 12, 31), dy: ["ny"] }; // no New Year words at all
    expect(isAbout(day("ny"), party)).toBe(true);
    const notIt = { ...v("Happy New Year sale tips", 2026, 12, 28), dy: [] }; // the model said no
    expect(isAbout(day("ny"), notIt)).toBe(false);
    expect(isAbout(day("ny"), v("Happy New Year sale tips", 2026, 12, 28))).toBe(true); // old data: the words decide
  });
  it("reads the label from the data file", () => {
    const row = (lab?: string) => ["a", 0, "t", 1, 0, 0, 0, 0, 0, 0, 0, [], 0, 0, 0, ...(lab ? [lab] : [])];
    const raw = { generatedAt: 1, lab: "2026-12-22", cats: [], langs: ["en"], channels: [{ h: "x", n: "x", cats: [] }] };
    const out = parse({ ...raw, videos: [row("ny,eidf?|funny"), row()] }).videos;
    expect(out[0]).toMatchObject({ dy: ["ny", "eidf"], ad: "funny", lq: 1 });
    expect(out[1].dy).toEqual([]); // judged: no day
    expect(parse({ ...raw, lab: undefined, videos: [row()] }).videos[0].dy).toBeUndefined(); // before the engine
  });
});
