/**
 * "Animated Video References": a built-in channel list of animated brand / business storytelling channels, with a
 * switch that keeps only the videos about brands, marketing, sales and sales psychology.
 * Pure and tiny — rank.ts uses isBrandRef, lists.ts makes the list.
 */
import type { CatId } from "./categories";
import type { Short } from "./types";

export const ANIMREF_ID = "animref";
export const ANIMREF_NAME = "Animated Video References";
export const ANIMREF_ICON = "🎞️";
/** The channels the list was made with (every device gets these at first) … */
export const ANIMREF_CHANNELS = ["@zackdfilms", "@KuldeepSinghaniaShorts", "@mangeshshindeshorts", "@Thinketh-"];
/** … and the ones added later: each is put in the list once per device, so what you take out stays out. */
export const ANIMREF_MORE = [
  "@TheOutliners.",
  "@ByAnuragBansal",
  "@TheBrandSaga",
  "@quietwolfz",
  "@Shivanshu.Agrawal",
  "@rahulmalodiaofficial",
  "@tanmandhanse",
  "@marketing.yatra1",
  "@SunilChoudhary_51",
  "@nitishrajputshorts",
  "@hridyam_jain",
  "@andyyjiang",
  "@drew_carrell",
  "@OurFuture",
  "@DRshorts",
  "@GrowthX",
  "@shankar_unravelled",
  "@DougSharpe",
  "@DannoDraws",
  "@VivekSingh-Ideas",
  "@SmartNonsense",
  "@H1T1",
  "@GenZway",
  "@designbyarpit",
  "@iamayushshukla",
  "@iamkhalidfarhan",
  "@YashPratapSingh_0001",
  "@Artshishh",
  "@ThinkSchool",
  "@NoGoodHQ",
  "@TarunSinghTobadia",
  "@Chetankr_in",
  "@PriyanshuRax",
  "@GyanInfinet",
  "@ai_withsanskar",
  "@ashishrastogi8340",
  "@Business.Heroes",
  "@Money_Thesis",
  "@BenOnBrands",
  "@talkswithrochit",
  "@GrowWithYatin",
  "@Afrozz06",
  "@Realityofrevenue",
  "@Askran_Goyal",
  "@TherichTalkk",
  "@nykentertain",
  "@pranjalkamra",
  "@newgenytshorts",
  "@ProfitPocketLab",
  "@CuriousWolff",
  "@LiveHindiFacts",
  "@StoryBinder1",
  "@Shosial",
  "@Own-WayShorts",
  "@Rom",
  "@professorofai.official",
  "@ProfessorOfHow",
  "@HarshSolankiOfficial",
  "@The_PrinceMaurya",
  "@OriginCreator0",
  "@FactoHolic",
  "@ezExplains",
  "@Thiswasdesiigned",
];

/** Topics that already say "brand / marketing / sales" (the app's own sorting of a video, when it was not just a guess). */
const REF_CATS: readonly CatId[] = [
  "branding",
  "marketing",
  "sales",
  "brandads",
  "brandch",
  "brandfun",
  "stories",
  "founders",
  "ecom",
  "agency",
];

/** Words that mark a brand, marketing or sales title. Only a stand-in until the judged videos (ref.json) have loaded. */
const REF_WORDS =
  /\b(brands?|branding|marketing|sales?|selling|customers?|consumers?|psychology|pricing|prices?|discounts?|advertis\w*|ads?|campaigns?|logos?|packaging|startups?|founders?|ceo|business|compan(?:y|ies)|profits?|revenue|billion\w*|nike|apple|coca[- ]?cola|pepsi|mcdonald'?s|amazon|tesla|starbucks|google|ambani|tata)\b|ब्रांड|मार्केटिंग|ব্র্যান্ড|মার্কেটিং/i;

/** Is this video about brands, marketing, sales or sales psychology? (`cats` = its categories, your fix first) */
export const isBrandRef = (s: Pick<Short, "t" | "g">, cats: readonly CatId[]): boolean =>
  (!s.g && cats.some((c) => REF_CATS.includes(c))) || REF_WORDS.test(s.t);

// ---------- your answers (✓ belongs / ✗ doesn't, in a video's ⋯ menu) ----------
/** 1 = belongs with the brand & marketing videos, 0 = doesn't. Synced; it always wins over the automatic sorting. */
export type RefFix = Record<string, 0 | 1>;
export function normRefFix(o: unknown): RefFix {
  const out: RefFix = {};
  if (o && typeof o === "object") for (const [id, a] of Object.entries(o)) if (a === 0 || a === 1) out[id] = a;
  return out;
}

// ---------- what the feed shows ----------
/** How much of the list: 1 = brands, marketing and sales; 2 = also business knowledge; 0 = every video. */
export type RefMode = 0 | 1 | 2;
/** Which part of the world ("" = anywhere). Asia means India, Bangladesh and the rest of Asia together. */
export type RefRegion = "" | "I" | "B" | "asia" | "W" | "G";
export const REGIONS: { id: RefRegion; label: string }[] = [
  { id: "", label: "🌍 All regions" },
  { id: "I", label: "🇮🇳 India" },
  { id: "B", label: "🇧🇩 Bangladesh" },
  { id: "asia", label: "🌏 Asia" },
  { id: "W", label: "🌎 Outside Asia" },
  { id: "G", label: "🌐 Global" },
];
/** How the channel's videos are made: animated, a person talking to the camera, or neither (stock footage, graphics, clips). */
export type RefFormat = "" | "A" | "T" | "O";
export const FORMATS: { id: RefFormat; label: string }[] = [
  { id: "", label: "🎞️ All formats" },
  { id: "A", label: "✏️ Animated" },
  { id: "T", label: "🗣️ Talking head" },
  { id: "O", label: "🎬 Other" },
];
/** Judged by looking at each channel's videos (handles in lower case). The rest of the list is talking head. */
const ANIMATED =
  "zackdfilms theoutliners. quietwolfz dannodraws benonbrands nykentertain professorofai.official professorofhow thiswasdesiigned".split(
    " ",
  );
const OTHER =
  "thinketh- thebrandsaga marketing.yatra1 ourfuture drshorts smartnonsense designbyarpit artshishh priyanshurax gyaninfinet ashishrastogi8340 business.heroes money_thesis afrozz06 askran_goyal therichtalkk newgenytshorts profitpocketlab curiouswolff livehindifacts storybinder1".split(
    " ",
  );
export const formatOf = (handle: string): RefFormat => {
  const h = handle.replace(/^@/, "").toLowerCase();
  return ANIMATED.includes(h) ? "A" : OTHER.includes(h) ? "O" : "T";
};
export const MODE_LABEL: Record<RefMode, string> = { 1: "🏷️ Brand & marketing", 2: "🏷️ + Business", 0: "🏷️ All videos" };

const KEY_MODE = "ecomgy-reel-feed.animref-mode";
const KEY_REGION = "ecomgy-reel-feed.animref-region";
const KEY_FORMAT = "ecomgy-reel-feed.animref-format";
const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private window: it just won't be remembered */
  }
};
let mode: RefMode | undefined;
export function refMode(): RefMode {
  if (mode === undefined) {
    const v = read(KEY_MODE);
    mode = v === "0" ? 0 : v === "2" ? 2 : 1; // brand & marketing until you change it
  }
  return mode;
}
export const nextMode = (m: RefMode): RefMode => (m === 1 ? 2 : m === 2 ? 0 : 1);
export function setRefMode(m: RefMode) {
  mode = m;
  write(KEY_MODE, String(m));
}
let region: RefRegion | undefined;
export function refRegion(): RefRegion {
  if (region === undefined) {
    const v = read(KEY_REGION);
    region = REGIONS.some((r) => r.id === v) ? (v as RefRegion) : "";
  }
  return region;
}
export function setRefRegion(r: RefRegion) {
  region = r;
  write(KEY_REGION, r);
}
export const nextRegion = (r: RefRegion): RefRegion => REGIONS[(REGIONS.findIndex((x) => x.id === r) + 1) % REGIONS.length].id;
let format: RefFormat | undefined;
export function refFormat(): RefFormat {
  if (format === undefined) {
    const v = read(KEY_FORMAT);
    format = FORMATS.some((f) => f.id === v) ? (v as RefFormat) : "";
  }
  return format;
}
export function setRefFormat(f: RefFormat) {
  format = f;
  write(KEY_FORMAT, f);
}
export const nextFormat = (f: RefFormat): RefFormat => FORMATS[(FORMATS.findIndex((x) => x.id === f) + 1) % FORMATS.length].id;
/** One word for "what is the feed showing", so caches know when to refresh. */
export const refKey = () => `${refMode()}${refRegion()}${refFormat()}${data ? 1 : 0}`;

// ---------- the judged videos (public/data/ref.json, made by scripts/animref.ts) ----------
interface RefData {
  strong: Set<string>;
  more: Set<string>;
  region: Record<"I" | "B" | "A" | "W", Set<string>>;
}
let data: RefData | null = null;
const ids = (x: unknown) => new Set(typeof x === "string" ? x.split(" ").filter(Boolean) : []);
/** Loads the judged videos once. Resolves true when they are there (the feed then re-draws). */
export async function loadRef(base: string): Promise<boolean> {
  if (data) return false;
  try {
    const r = await fetch(`${base}data/ref.json`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!r.ok) return false;
    const j = await r.json();
    data = { strong: ids(j.s), more: ids(j.e), region: { I: ids(j.r?.I), B: ids(j.r?.B), A: ids(j.r?.A), W: ids(j.r?.W) } };
    return true;
  } catch {
    return false; // until it loads, the word list above stands in
  }
}

/** The automatic judgement: 2 brand / marketing / sales, 1 business, 0 neither. (Until the judged videos load: the word list.) */
export const refAuto = (s: Pick<Short, "id" | "t" | "g">, cats: readonly CatId[]): RefMode =>
  data ? (data.strong.has(s.id) ? 2 : data.more.has(s.id) ? 1 : 0) : isBrandRef(s, cats) ? 2 : 0;

/** The test for the Animated Video References feed, or undefined when it should show everything. */
export const refFilter = (fix: RefFix = {}) => refTest(refMode(), refRegion(), refFormat(), fix);

/** Is this channel one of the Animated Video References channels (the ones whose videos were judged)? */
let refHandles: Set<string> | undefined;
export const isRefChannel = (handle: string): boolean => {
  refHandles ??= new Set([...ANIMREF_CHANNELS, ...ANIMREF_MORE].map((h) => h.toLowerCase()));
  return refHandles.has(handle.toLowerCase());
};

/** The same test for a mode and region of your choice (a channel page uses its own mode). */
export function refTest(
  m: RefMode,
  rg: RefRegion,
  fmt: RefFormat = "",
  fix: RefFix = {},
): ((s: Pick<Short, "id" | "t" | "g">, cats: readonly CatId[], handle?: string) => boolean) | undefined {
  if (!m && !rg && !fmt) return undefined;
  return (s, cats, handle) => {
    if (fmt && handle !== undefined && formatOf(handle) !== fmt) return false; // how the channel makes its videos
    const auto = refAuto(s, cats);
    const level = s.id in fix ? (fix[s.id] ? 2 : 0) : auto; // your ✓ / ✗ first
    if (!data) return m === 0 || level > 0; // not loaded yet: the word list
    if (m === 1 && level < 2) return false;
    if (m === 2 && level < 1) return false;
    if (!rg) return true;
    if (!level || !auto) return false; // the region is only known for videos the sorting found to be about brands or business
    const inI = data.region.I.has(s.id);
    const inB = data.region.B.has(s.id);
    const inA = data.region.A.has(s.id);
    if (rg === "I") return inI;
    if (rg === "B") return inB;
    if (rg === "asia") return inI || inB || inA;
    if (rg === "W") return !inI && !inB && !inA && data.region.W.has(s.id);
    return !inI && !inB && !inA && !data.region.W.has(s.id); // global: no country
  };
}
