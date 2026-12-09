/**
 * Writes public/data/ref.json for the "Animated Video References" list: which of its videos are about brands,
 * marketing and sales, and which part of the world each is about. Run after the fetch scripts (see deploy.yml).
 *
 *  - Videos in ref/training.tsv were judged by hand: their label is used as it is.
 *  - Newer videos are judged by the small model in ref/model.json (learned from those labels).
 *
 * Output: { s: "id id …" brand/marketing/sales, e: "id …" business/maybe, r: { I, B, A: "id …" } } (relevant videos
 * with no region listed are Global).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ANIMREF_CHANNELS, ANIMREF_MORE } from "../src/animref";
import { features, type Model, probability } from "./refmodel";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "public/data/ref.json");
type Raw = { channels: { h: string }[]; videos: [string, number, string, ...unknown[]][] };

const handles = new Set([...ANIMREF_CHANNELS, ...ANIMREF_MORE].map((h) => h.toLowerCase()));
const known = new Map<string, { tier: string; region: string }>();
for (const l of readFileSync(join(ROOT, "ref/training.tsv"), "utf8").split(/\r?\n/)) {
  const [id, , tier, region] = l.split("\t");
  if (id) known.set(id, { tier, region });
}
const model = JSON.parse(readFileSync(join(ROOT, "ref/model.json"), "utf8")) as {
  rel: Model;
  strong: Model;
  reg: Record<"I" | "B" | "A" | "W", Model>;
};
const BANGLA = /[ঀ-৿]|bangladesh|dhaka|bkash|walton|daraz|aarong|grameenphone|\btaka\b|\bpran\b|bashundhara|\bsquare\b.*pharma/i;

const s: string[] = [];
const e: string[] = [];
const r: Record<"I" | "B" | "A" | "W", string[]> = { I: [], B: [], A: [], W: [] };
let fromLabels = 0;
let fromModel = 0;
const seen = new Set<string>();
for (const file of ["shorts", "long"]) {
  const path = join(ROOT, `public/data/${file}.json`);
  if (!existsSync(path)) continue;
  const d = JSON.parse(readFileSync(path, "utf8")) as Raw;
  for (const v of d.videos) {
    const h = d.channels[v[1]]?.h;
    if (!h || !handles.has(h.toLowerCase()) || seen.has(v[0])) continue;
    seen.add(v[0]);
    let level = 0; // 2 brand/marketing/sales, 1 business or unsure
    let region = "G";
    const hand = known.get(v[0]);
    if (hand) {
      fromLabels++;
      level = "BMS".includes(hand.tier) ? 2 : hand.tier === "E" || hand.tier === "?" ? 1 : 0;
      region = hand.region;
    } else {
      fromModel++;
      const f = features(v[2], h);
      const p = probability(model.rel, f);
      level = p < 0.45 ? 0 : p >= 0.5 && probability(model.strong, f) >= 0.5 ? 2 : 1;
      if (level) {
        const best = (["I", "A", "W"] as const).map((k) => [k, probability(model.reg[k], f)] as const).sort((a, b) => b[1] - a[1])[0];
        region = BANGLA.test(v[2]) ? "B" : best[1] >= 0.5 ? best[0] : "G";
      }
    }
    if (!level) continue;
    (level === 2 ? s : e).push(v[0]);
    if (region === "I" || region === "B" || region === "A" || region === "W") r[region].push(v[0]);
  }
}
writeFileSync(
  OUT,
  JSON.stringify({ s: s.join(" "), e: e.join(" "), r: { I: r.I.join(" "), B: r.B.join(" "), A: r.A.join(" "), W: r.W.join(" ") } }),
);
console.log(
  `Animated Video References: ${s.length} brand/marketing/sales + ${e.length} business videos (${fromLabels} judged by hand, ${fromModel} by the model); India ${r.I.length}, Bangladesh ${r.B.length}, other Asia ${r.A.length}, outside Asia ${r.W.length}`,
);
