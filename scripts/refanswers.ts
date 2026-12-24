/**
 * Your ✓ / ✗ answers (Menu → Sorting → "Save my answers as a file") turned into labels for ref/training.tsv, so the
 * model learns from them. Used by scripts/train-ref.ts.
 *
 * Answers file, one video per line: id, channel, yes/no, title (tab-separated; a first line starting with "id" is a header).
 */
export interface RefRow {
  id: string;
  ch: string;
  tier: string; // B/M/S brand, marketing, sales; E business; ? unsure; N neither
  region: string; // I/B/A/W/G, or - when not relevant
  title: string;
}
export interface Answer {
  id: string;
  ch: string;
  yes: boolean;
  title: string;
}

export function parseAnswers(text: string): Answer[] {
  const out: Answer[] = [];
  for (const l of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const [id, ch, a, ...t] = l.split("\t");
    const title = t.join(" ").trim();
    if (id === "id" || !id || !ch || !title || (a !== "yes" && a !== "no")) continue;
    out.push({ id, ch, yes: a === "yes", title });
  }
  return out;
}

/** The rows with your answers in them: changed where they disagree, added when the video is new. `rows` is not changed. */
export function applyAnswers(rows: readonly RefRow[], answers: readonly Answer[], regionOf: (title: string, ch: string) => string) {
  const at = new Map(rows.map((r, i) => [r.id, i]));
  const out = rows.map((r) => ({ ...r }));
  let changed = 0;
  let added = 0;
  for (const a of answers) {
    const i = at.get(a.id);
    const old = i === undefined ? undefined : out[i];
    if (old && (a.yes ? "BMS".includes(old.tier) : old.tier === "N")) continue; // it already says so
    const region = a.yes ? (old && old.region !== "-" ? old.region : regionOf(a.title, a.ch)) : "-";
    const row: RefRow = { id: a.id, ch: old?.ch ?? a.ch, tier: a.yes ? "B" : "N", region, title: old?.title ?? a.title };
    if (i === undefined) {
      at.set(a.id, out.push(row) - 1);
      added++;
    } else {
      out[i] = row;
      changed++;
    }
  }
  return { rows: out, changed, added };
}
