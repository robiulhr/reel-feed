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
export const ANIMREF_CHANNELS = ["@zackdfilms", "@KuldeepSinghaniaShorts", "@mangeshshindeshorts", "@Thinketh-"];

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

/** Words in a title that mark a brand, marketing, sales or sales-psychology video (English and Hindi/Hinglish). */
const REF_WORDS =
  /\b(brands?|branding|marketing|marketer|sales?|selling|sell|sold|customers?|consumers?|buyers?|shoppers?|psychology|psychological|pricing|prices?|priced|discounts?|offers?|deals?|advertis\w*|ads?|commercials?|campaigns?|slogans?|taglines?|logos?|packaging|startups?|founders?|ceo|entrepreneurs?|business(?:es)?|compan(?:y|ies)|profits?|revenue|billion(?:aire)?s?|stores?|retail\w*|products?|market|trick|strategy|strateg(?:y|ies)|nike|apple|coca[- ]?cola|pepsi|mcdonald'?s|amazon|tesla|starbucks|ikea|adidas|samsung|netflix|zara|tata|ambani|walmart|google|disney|lego|ferrari|rolex|gucci|louis vuitton|burger king|kfc|domino'?s|patanjali|amul|parle|money|rich|wealthw*|buy|buying|bought|luxury|expensive|cheap|free|shops?|shopping|mall|empire|monopoly|loss|losses|airlines?|banks?|adani|jio|reliance|flipkart|zomato|swiggy|paytm|ola|byjuw*|maruti|hyundai|toyota|bmw|mercedes|uber|meta|facebook|instagram|youtube|openai|microsoft|intel|nvidia|sony|nokia|kodak|pizza|cola|chips|biscuits?|maggi|nestle|unilever|colgate|dove|lays|cadbury|oreo|mrbeast|cost|worth|dollars?|rupees?|crore|lakh|trillion|investors?|investw*|ipo|stock|shares|valuation|scam|fraud|rebrandw*|label|loyalty|subscription|membership|coupon|upsell|bundle|scarcity|fomo|anchorw*|nudge|persuasion|influence|habit|addictw*|manipulatw*)\b|ब्रांड|मार्केटिंग|बिज़नेस|बिजनेस|कंपनी|सेल्स|ग्राहक|विज्ञापन|ব্র্যান্ড|মার্কেটিং|ব্যবসা|কোম্পানি|বিজ্ঞাপন|বিক্রি/i;

/** Is this video about brands, marketing, sales or sales psychology? (`cats` = its categories, your fix first) */
export const isBrandRef = (s: Pick<Short, "t" | "g">, cats: readonly CatId[]): boolean =>
  (!s.g && cats.some((c) => REF_CATS.includes(c))) || REF_WORDS.test(s.t);

// "Brand & marketing only" is kept on this device, like the other view choices
const KEY = "ecomgy-reel-feed.animref-only";
let only: boolean | undefined;
export function refOnly(): boolean {
  if (only === undefined) {
    try {
      only = localStorage.getItem(KEY) !== "0"; // on until you switch it off
    } catch {
      only = true;
    }
  }
  return only;
}
export function setRefOnly(on: boolean) {
  only = on;
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* private window: it just won't be remembered */
  }
}
