/**
 * The small models behind special days and ad types. They judge videos the one-off AI pass (days/ai-labels.json)
 * never saw: every new video and new channel, at each data refresh, without any AI.
 *  - one yes/no model per special day (about it or made for it), one per ad type (for Famous Brand Ads videos)
 *  - clues: title words and word pairs, description and tag words, the channel, the calendar's own words, and how
 *    close the posting date is to each day (a party video posted on 30 December, with no special words)
 * Shared by scripts/train-labels.ts (learning) and scripts/fetch.ts / fetchlong.ts (using). Same learning as
 * "Animated Video References" (refmodel.ts).
 */
import { DAYS, isAbout, norm, spans } from "../src/calendar";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Short } from "../src/types";
import { type Model, probability } from "./refmodel";

export interface LabelText {
  t: string;
  d?: string;
  tg?: string[];
  ch: string;
  p: number; // posted, unix seconds
}
export interface LabelModel {
  made: string;
  days: Record<string, Model>;
  ads: Record<string, Model>;
}
/** Ad types, in the order the app shows them. */
export const AD_TYPES = [
  "story",
  "funny",
  "product",
  "celeb",
  "festival",
  "social",
  "animated",
  "jingle",
  "rivalry",
  "real",
  "stunt",
  "breakdown",
  "notad",
] as const;

const MS = 864e5;
const CAL = DAYS.filter((d) => !d.weekly);
/** Each day's dates around a year (cached per year). */
const spanCache = new Map<number, [string, number, number][]>();
function around(y: number) {
  let out = spanCache.get(y);
  if (!out) {
    out = [];
    for (const yy of [y - 1, y, y + 1]) for (const d of CAL) for (const [s, e] of spans(d, yy)) out.push([d.id, s, e]);
    spanCache.set(y, out);
  }
  return out;
}
const words = (t: string) => (t.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => w.length > 1);

/** The clues for one video. */
export function labelFeats(v: LabelText): string[] {
  const f = new Set<string>();
  const title = norm(v.t.replace(/https?:\/\/\S+/g, " "));
  const tw = words(title);
  tw.forEach((w, i) => {
    f.add(`w:${w}`);
    if (i + 1 < tw.length) f.add(`b:${w}_${tw[i + 1]}`);
  });
  const desc = norm((v.d ?? "").replace(/https?:\/\/\S+/g, " "));
  for (const w of words(desc).slice(0, 80)) f.add(`d:${w}`);
  for (const g of v.tg ?? []) f.add(`g:${norm(g)}`);
  f.add(`c:${v.ch.toLowerCase()}`);
  const all = `${title} ${desc} ${(v.tg ?? []).map(norm).join(" ")}`;
  for (const d of CAL) {
    if (d.strong?.test(title)) f.add(`rt:${d.id}`);
    else if (d.strong?.test(all)) f.add(`rd:${d.id}`);
    if (d.near?.test(all)) f.add(`rn:${d.id}`);
  }
  const p = v.p * 1000;
  for (const [id, s, e] of around(new Date(p).getFullYear())) {
    if (p >= s - 7 * MS && p <= e + MS) f.add(`m:${id}`);
    else if (p >= s - 28 * MS && p <= e + 2 * MS) f.add(`n:${id}`);
  }
  return [...f];
}

export interface Labelled {
  days: string[];
  daysGuessed: boolean;
  ad?: string;
  adGuessed?: boolean;
}
/** A day only when the model is this sure: at 50% about half of what it tagged on its own was wrong (Dec 2026). */
const SURE = 0.8;
/** The model's judgement: days at 80% or more that the video's words or date point to (guessed under 90%), the
 * likeliest ad type (guessed under 60%). */
export function judge(m: LabelModel, v: LabelText, isAd: boolean): Labelled {
  const f = labelFeats(v);
  const days: string[] = [];
  let low = false;
  const has = new Set(f);
  for (const [id, dm] of Object.entries(m.days)) {
    // only with the day's own words, or posted near it: the channel or a loose word alone is never enough
    // (it had a 2016 Oslo travel vlog down as New Year)
    if (!["rt", "rd", "rn", "m", "n"].some((k) => has.has(`${k}:${id}`))) continue;
    const pr = probability(dm, f);
    if (pr >= SURE) {
      days.push(id);
      if (pr < 0.9) low = true;
    }
  }
  const out: Labelled = { days, daysGuessed: low };
  if (isAd) {
    let best = "";
    let bp = 0;
    for (const [id, am] of Object.entries(m.ads)) {
      const pr = probability(am, f);
      if (pr > bp) [best, bp] = [id, pr];
    }
    if (best) Object.assign(out, { ad: best, adGuessed: bp < 0.6 });
  }
  return out;
}

/** The AI's label in days/ai-labels.json: "ny,eidf|funny" ("?" after a part = it was guessing). */
export function parseLabel(s: string): Labelled {
  const [d = "", a = ""] = s.split("|");
  const dg = d.endsWith("?");
  const ag = a.endsWith("?");
  const days = d.replace("?", "").split(",").filter(Boolean);
  const ad = a.replace("?", "");
  return { days, daysGuessed: dg, ...(ad ? { ad, adGuessed: ag } : {}) };
}
/** For the data files: "ny,eidf" / "ny?" (guessed), and "funny" / "funny?". */
export const daysField = (l: Labelled) => (l.days.length ? l.days.join(",") + (l.daysGuessed ? "?" : "") : "");
export const adField = (l: Labelled) => (l.ad ? l.ad + (l.adGuessed ? "?" : "") : "");

/**
 * The label a data refresh writes for one video ("ny,eidf?|funny"; "" = no day, no type): the AI's where it read
 * the video, else the models'. Days with no model (too few examples, the weekly ones) still come from the
 * calendar's own words, as the app did before, so nothing that matched then is lost.
 */
export function labelFor(m: LabelModel | undefined, ai: string | undefined, v: LabelText, isAd: boolean): string {
  const l = ai !== undefined ? parseLabel(ai) : m ? judge(m, v, isAd) : { days: [], daysGuessed: false };
  const s = { t: v.t, p: v.p } as Short;
  // (where the AI read the video it judged every day but the weekly ones: its "no" stands)
  for (const d of DAYS)
    if ((ai === undefined || d.weekly) && !(m && d.id in m.days) && !l.days.includes(d.id) && isAbout(d, s)) l.days.push(d.id);
  if (!isAd) delete l.ad;
  const ad = adField(l);
  return daysField(l) + (ad ? `|${ad}` : "");
}

/** days/model.json and days/ai-labels.json, for a data refresh (either may be missing: then words only). */
export function loadLabels(root: string) {
  const read = (f: string) => (existsSync(join(root, f)) ? JSON.parse(readFileSync(join(root, f), "utf8")) : undefined);
  const model = read("days/model.json") as LabelModel | undefined;
  const ai = (read("days/ai-labels.json")?.labels ?? {}) as Record<string, string>;
  return { model, ai, made: model?.made ?? "words" };
}
