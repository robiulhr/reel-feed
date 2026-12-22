/**
 * Learns the special-day and ad-type models (days/model.json) from the labels in days/ai-labels.json (the one-off AI
 * pass, plus any fixes added there), using the saved video texts in data/cache.json and data/long-cache.json.
 *
 *   npm run train:labels      learn, print how accurate it is on videos it did not see, write the model
 *
 * Videos without a label that no word or date points to count as "no special day" examples.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type LabelModel, type LabelText, labelFeats, parseLabel } from "./labelmodel";
import { fit, type Model, probability, slim } from "./refmodel";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const labels = JSON.parse(readFileSync(join(ROOT, "days/ai-labels.json"), "utf8")).labels as Record<string, string>;
const texts: Record<string, LabelText> = {};
for (const f of ["data/cache.json", "data/long-cache.json"])
  if (existsSync(join(ROOT, f))) Object.assign(texts, JSON.parse(readFileSync(join(ROOT, f), "utf8")).videos);

const hash = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const test = (id: string) => hash(id) % 5 === 0; // 1 in 5 kept aside to measure accuracy

interface Row {
  id: string;
  f: string[];
  days: string[];
  ad?: string;
}
const rows: Row[] = [];
for (const [id, s] of Object.entries(labels)) {
  const v = texts[id];
  if (!v) continue;
  const l = parseLabel(s);
  rows.push({ id, f: labelFeats(v), days: l.days, ad: l.ad });
}
// extra "no day" examples: unlabelled videos with no day word at all (1 in 8, to keep it quick)
let extra = 0;
for (const [id, v] of Object.entries(texts)) {
  if (labels[id] !== undefined || hash(id) % 8) continue;
  const f = labelFeats(v);
  if (f.some((x) => /^r[tdn]:/.test(x))) continue; // no day word anywhere (the AI read every video that had one)
  rows.push({ id, f, days: [] });
  extra++;
}
console.log(`${Object.keys(labels).length} AI labels (${rows.length - extra} with saved text) + ${extra} "no day" examples`);

// a rare "yes" counts at most 5× a "no": fully balanced, it tagged 3 wrong videos for every right one (Dec 2026 test)
const CAP = Number(process.env.CAP ?? 5);
const CUTS = [0.5, 0.7, 0.8, 0.9, 0.95];
const MIN = 8; // fewer examples than this: the calendar's words handle that day alone
function learn(all: Row[], has: (r: Row) => boolean, pool: (r: Row) => boolean) {
  const data = all.filter(pool).map((r) => ({ f: r.f, y: (has(r) ? 1 : 0) as 0 | 1 }));
  return data.filter((r) => r.y).length >= MIN ? fit(data, 20, 0.2, 1e-5, CAP) : undefined;
}
function measure(name: string, has: (r: Row) => boolean, pool: (r: Row) => boolean) {
  const m = learn(
    rows.filter((r) => !test(r.id)),
    has,
    pool,
  );
  if (!m) return;
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (const r of rows.filter((r) => test(r.id) && pool(r))) {
    const pr = probability(m, r.f);
    CUTS.forEach((c, i) => {
      if (pr >= c && has(r)) cut[i][0]++;
      else if (pr >= c) cut[i][1]++;
      else if (has(r)) cut[i][2]++;
    });
    const yes = pr >= 0.5;
    if (yes && has(r)) tp++;
    else if (yes) fp++;
    else if (has(r)) fn++;
  }
  if (tp + fn >= 3) report.push(`${name}: found ${tp} of ${tp + fn}, ${fp} wrong`);
  totals[0] += tp;
  totals[1] += fp;
  totals[2] += fn;
}
const report: string[] = [];
const cut = CUTS.map(() => [0, 0, 0]);
const totals = [0, 0, 0];

const dayIds = [...new Set(rows.flatMap((r) => r.days))];
const adIds = [...new Set(rows.flatMap((r) => (r.ad ? [r.ad] : [])))];
const isAdRow = (r: Row) => !!r.ad;
const any = () => true;

for (const d of dayIds) measure(d, (r) => r.days.includes(d), any);
const dayTotals = [...totals];
console.log(
  `\nSpecial days, on videos it did not see: found ${dayTotals[0]} of ${dayTotals[0] + dayTotals[2]} (${pct(dayTotals[0], dayTotals[0] + dayTotals[2])}), ${dayTotals[1]} wrong (${pct(dayTotals[1], dayTotals[0] + dayTotals[1])} of what it picked)`,
);
console.log(report.join(" · "));
console.log(CUTS.map((c, i) => `at ${c}: found ${cut[i][0]}/${cut[i][0] + cut[i][2]}, ${cut[i][1]} wrong`).join(" | "));
report.length = 0;
totals.fill(0);
for (const a of adIds) measure(a, (r) => r.ad === a, isAdRow);
console.log(`\nAd types (yes/no per type): found ${totals[0]} of ${totals[0] + totals[2]}, ${totals[1]} wrong`);
console.log(report.join(" · "));
// the likeliest type, as the app uses it
{
  const train = rows.filter((r) => !test(r.id) && isAdRow(r));
  const ms: [string, Model][] = adIds.flatMap((a) => {
    const m = learn(train, (r) => r.ad === a, any);
    return m ? [[a, m] as [string, Model]] : [];
  });
  const held = rows.filter((r) => test(r.id) && isAdRow(r));
  const best = (f: string[]) => {
    let top = "";
    let p = 0;
    for (const [a, m] of ms) if (probability(m, f) > p) [top, p] = [a, probability(m, f)];
    return top;
  };
  const right = held.filter((r) => best(r.f) === r.ad).length;
  console.log(`Ad type picked right: ${right} of ${held.length} (${pct(right, held.length)})`);
}

const model: LabelModel = { made: new Date().toISOString().slice(0, 10), days: {}, ads: {} };
for (const d of dayIds) {
  const m = learn(rows, (r) => r.days.includes(d), any);
  if (m) model.days[d] = slim(m, 0.15);
}
for (const a of adIds) {
  const m = learn(rows, (r) => r.ad === a, isAdRow);
  if (m) model.ads[a] = slim(m, 0.15);
}
writeFileSync(join(ROOT, "days/model.json"), JSON.stringify(model));
console.log(`\nWrote days/model.json: ${Object.keys(model.days).length} day models, ${Object.keys(model.ads).length} ad-type models`);

function pct(a: number, b: number) {
  return `${Math.round((a / Math.max(1, b)) * 100)}%`;
}
