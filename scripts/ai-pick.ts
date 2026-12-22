// Picks the videos for the one-off AI pass (special days + ad types) and writes them in batches.
//   npx tsx <this> <repo>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DAYS, norm, spans } from "../src/calendar";

const root = process.argv[2];
const out = join(process.argv[3] ?? ".", "batches");
mkdirSync(out, { recursive: true });
const MS = 864e5;
interface C {
  ch: string;
  t: string;
  p: number;
  d?: string;
  tg?: string[];
}
const lib = new Map<string, { ad: boolean; ch: string }>();
for (const f of ["shorts", "long"]) {
  const d = JSON.parse(readFileSync(join(root, "public/data", `${f}.json`), "utf8"));
  const ai = d.cats.indexOf("brandads");
  for (const v of d.videos) lib.set(v[0], { ad: Array.isArray(v[11]) && v[11].includes(ai), ch: d.channels[v[1]]?.n ?? "" });
}
const cache: Record<string, C> = {};
for (const f of ["data/cache.json", "data/long-cache.json"]) Object.assign(cache, JSON.parse(readFileSync(join(root, f), "utf8")).videos);
// single major global days: 10 days before to 1 after
const major = DAYS.filter((d) => d.imp === 1 && d.g && !d.weekly);
const wins: [number, number][] = [];
for (const d of major)
  for (let y = 2023; y <= 2027; y++) for (const [s, e] of spans(d, y)) if (e - s <= 3 * MS) wins.push([s - 10 * MS, e + 1 * MS]);
let nWord = 0,
  nDate = 0,
  nAd = 0;
const pick: string[] = [];
for (const [id, m] of lib) {
  const v = cache[id];
  if (!v) continue;
  const all = norm(`${v.t} ${v.d ?? ""} ${(v.tg ?? []).join(" ")}`);
  const word = DAYS.some((d) => !d.weekly && (d.strong?.test(all) || d.near?.test(all)));
  const date = wins.some(([a, b]) => v.p * 1000 >= a && v.p * 1000 <= b);
  if (word) nWord++;
  else if (date) nDate++;
  else if (m.ad) nAd++;
  const sampled = date && !word && !m.ad && [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 6 === 0;
  if (word || sampled || m.ad) {
    const desc = (v.d ?? "")
      .replace(/https?:\S+/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 280);
    const tags = (v.tg ?? []).slice(0, 12).join(", ");
    const day = new Date(v.p * 1000).toISOString().slice(0, 10);
    pick.push([id, day, m.ad ? "AD" : "", m.ch, v.t.replace(/\s+/g, " "), desc, tags].join(" ⟂ "));
  }
}
const SIZE = 300;
for (let i = 0; i * SIZE < pick.length; i++)
  writeFileSync(join(out, `b${String(i).padStart(3, "0")}.txt`), pick.slice(i * SIZE, (i + 1) * SIZE).join("\n"));
console.log({
  sampledDateOnly: pick.length - nWord - nAd,
  library: lib.size,
  withText: Object.keys(cache).length,
  word: nWord,
  dateOnly: nDate,
  adOnly: nAd,
  total: pick.length,
  batches: Math.ceil(pick.length / SIZE),
});
