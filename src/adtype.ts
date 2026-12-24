/**
 * Ad types of Famous Brand Ads videos (story, funny, product…). Each video's type is judged at the data refresh
 * (scripts/labelmodel.ts: the AI's label, or the small model's guess, "?"); your fix in the ⋯ menu always wins.
 * Only used in that topic. The picker is in adpick.ts, loaded when used.
 */
import type { Short } from "./types";

export const AD_TYPES: readonly [id: string, label: string][] = [
  ["story", "📖 Story"],
  ["funny", "😂 Funny"],
  ["product", "📦 Product"],
  ["celeb", "⭐ Celebrity"],
  ["festival", "🎉 Festival"],
  ["social", "💚 Social cause"],
  ["animated", "🎞️ Animated"],
  ["jingle", "🎵 Jingle"],
  ["rivalry", "⚔️ Rivalry"],
  ["real", "🙋 Real people"],
  ["stunt", "🎬 Stunt"],
  ["breakdown", "🔍 Ad breakdown"],
  ["notad", "🚫 Not an ad"],
];
/** The ones shown as chips; the rest are behind More… */
export const QUICK_ADS = ["story", "funny", "product", "celeb"];

export const isAd = (x: unknown): x is string => typeof x === "string" && AD_TYPES.some(([k]) => k === x);
export const adLabel = (id: string) => AD_TYPES.find(([k]) => k === id)?.[1] ?? id;
export function normAdFix(o: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (o && typeof o === "object") for (const [id, ad] of Object.entries(o)) if (isAd(ad)) out[id] = ad;
  return out;
}

/** A video's ad type: your fix, else the refresh's judgement. guessed = the model wasn't sure (and you didn't fix it). */
export function adOf(s: Short, st: { adFix: Record<string, string> }): { ad?: string; guessed: boolean } {
  const f = st.adFix[s.id];
  return f ? { ad: f, guessed: false } : { ad: s.ad, guessed: !!s.ad && !!((s.lq ?? 0) & 2) };
}

/** " · 😂 Funny" (? = a guess) after a video's views, while you're in the Famous Brand Ads topic; otherwise "". */
export function adTag(s: Short, st: { cats: readonly string[]; adFix: Record<string, string> }): string {
  if (!st.cats.includes("brandads")) return "";
  const { ad, guessed } = adOf(s, st);
  return ad ? ` · ${adLabel(ad)}${guessed ? " ?" : ""}` : "";
}
