/**
 * Learns the small model for "Animated Video References" from the hand-labelled videos in ref/training.tsv
 * (one line per video: id, channel, tier B/M/S/E/?/N, region I/B/A/W/G or -, title) and writes ref/model.json.
 *
 *   npm run train:ref                    learn, print how accurate it is on videos it did not see, write the model
 *   npm run train:ref -- answers.tsv     first put your ✓ / ✗ answers in training.tsv (the file from Menu → Sorting)
 *
 * Or fix a label in ref/training.tsv (or add lines) and run it again to teach the model your corrections.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyAnswers, parseAnswers, type RefRow } from "./refanswers";
import { features, fit, guessRegion, type Model, probability, slim } from "./refmodel";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TRAINING = join(ROOT, "ref/training.tsv");
let labels: RefRow[] = readFileSync(TRAINING, "utf8")
  .split(/\r?\n/)
  .filter(Boolean)
  .map((l) => {
    const [id, ch, tier, region, ...t] = l.split("\t");
    return { id, ch, tier, region, title: t.join("\t") };
  });

const answersFile = process.argv[2];
if (answersFile) {
  const answers = parseAnswers(readFileSync(answersFile, "utf8"));
  if (!answers.length) throw new Error(`No ✓ / ✗ answers found in ${answersFile}`);
  const { reg } = JSON.parse(readFileSync(join(ROOT, "ref/model.json"), "utf8")) as { reg: Record<"I" | "A" | "W", Model> };
  const r = applyAnswers(labels, answers, (title, ch) => guessRegion(reg, title, features(title, ch)));
  labels = r.rows;
  if (r.changed + r.added) writeFileSync(TRAINING, `${labels.map((x) => [x.id, x.ch, x.tier, x.region, x.title].join("\t")).join("\n")}\n`);
  console.log(
    `${answers.length} answers: ${r.changed} labels changed, ${r.added} videos added, ${answers.length - r.changed - r.added} already right`,
  );
}
const rows = labels.map((r) => ({ ...r, f: features(r.title, r.ch) }));

const strong = (t: string) => t === "B" || t === "M" || t === "S";
const relevant = (t: string) => t !== "N" && t !== "?";

// hold back 20% to measure on videos the model has not seen
let seed = 99;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const test: typeof rows = [];
const train: typeof rows = [];
for (const r of rows) (rnd() < 0.2 ? test : train).push(r);

const learn = (set: typeof rows) => ({
  rel: fit(set.map((r) => ({ f: r.f, y: relevant(r.tier) ? 1 : 0 }))), // any of B M S E
  strong: fit(set.filter((r) => relevant(r.tier)).map((r) => ({ f: r.f, y: strong(r.tier) ? 1 : 0 }))), // B M S rather than E
  reg: Object.fromEntries(
    (["I", "B", "A", "W"] as const).map((k) => [
      k,
      fit(set.filter((r) => relevant(r.tier) && r.region !== "-").map((r) => ({ f: r.f, y: r.region === k ? 1 : 0 }))),
    ]),
  ) as Record<"I" | "B" | "A" | "W", Model>,
});

const m = learn(train);
const report = (name: string, pred: (r: (typeof rows)[number]) => boolean, truth: (r: (typeof rows)[number]) => boolean, set = test) => {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  for (const r of set) {
    const p = pred(r);
    const t = truth(r);
    if (p && t) tp++;
    else if (p) fp++;
    else if (t) fn++;
  }
  console.log(
    `${name}: precision ${(tp / (tp + fp || 1)).toFixed(2)}, recall ${(tp / (tp + fn || 1)).toFixed(2)} (${tp} right, ${fp} wrong, ${fn} missed)`,
  );
};
console.log(`${train.length} videos to learn from, ${test.length} held back`);
for (const th of [0.4, 0.5, 0.6, 0.7])
  report(
    `relevant at ${th}`,
    (r) => probability(m.rel, r.f) >= th,
    (r) => relevant(r.tier),
  );
report(
  "brand/marketing/sales at 0.7",
  (r) => probability(m.rel, r.f) >= 0.5 && probability(m.strong, r.f) >= 0.5,
  (r) => strong(r.tier),
);
for (const k of ["I", "A", "W"] as const)
  report(
    `region ${k}`,
    (r) => probability(m.reg[k], r.f) >= 0.5,
    (r) => r.region === k,
    test.filter((r) => relevant(r.tier)),
  );

// the final model learns from everything
const all = learn(rows);
writeFileSync(
  join(ROOT, "ref/model.json"),
  JSON.stringify({
    rel: slim(all.rel),
    strong: slim(all.strong),
    reg: { I: slim(all.reg.I), B: slim(all.reg.B), A: slim(all.reg.A), W: slim(all.reg.W) },
  }),
);
console.log("wrote ref/model.json");
