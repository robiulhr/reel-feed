/**
 * The small text model behind "Animated Video References": it judges videos that were published after the
 * hand-labelled set (ref/training.tsv) was made. Plain logistic regression on the words, word pairs and emojis of a
 * title (plus the channel). Shared by scripts/train-ref.ts (learning) and scripts/animref.ts (using).
 */
const EMOJI = /\p{Extended_Pictographic}/gu;

/** Features of a title: words, word pairs, emojis, the channel, a "?" and "vs". */
export function features(title: string, channel: string): string[] {
  const text = title
    .toLowerCase()
    .replace(/\|.*$/, " ") // the channel signature after "|"
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .replace(/https?:\/\/\S+/g, " ");
  const words = (text.match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1);
  const f = new Set<string>();
  words.forEach((w, i) => {
    f.add(`w:${w}`);
    if (i + 1 < words.length) f.add(`b:${w}_${words[i + 1]}`);
  });
  for (const e of title.match(EMOJI) ?? []) f.add(`e:${e}`);
  f.add(`c:${channel.toLowerCase()}`);
  if (title.includes("?")) f.add("q");
  if (/ vs /i.test(title)) f.add("vs");
  return [...f];
}

export interface Model {
  b: number;
  w: Record<string, number>;
}

export function probability(m: Model, feats: string[]): number {
  let z = m.b;
  for (const f of feats) z += m.w[f] ?? 0;
  return 1 / (1 + Math.exp(-z));
}

const BANGLA = /[ঀ-৿]|bangladesh|dhaka|bkash|walton|daraz|aarong|grameenphone|\btaka\b|\bpran\b|bashundhara|\bsquare\b.*pharma/i;
/** Which part of the world a relevant video is about: B Bangladesh, I India, A other Asia, W outside Asia, G no country. */
export function guessRegion(reg: Record<"I" | "A" | "W", Model>, title: string, feats: string[]): string {
  if (BANGLA.test(title)) return "B";
  const best = (["I", "A", "W"] as const).map((k) => [k, probability(reg[k], feats)] as const).sort((a, b) => b[1] - a[1])[0];
  return best[1] >= 0.5 ? best[0] : "G";
}

/** Learns a binary model (class-balanced, L2). rows: features + 0/1. Deterministic. */
/** maxW caps how much more a rare "yes" example counts than a "no" (Infinity = fully balanced). */
export function fit(rows: { f: string[]; y: 0 | 1 }[], epochs = 25, lr = 0.2, l2 = 1e-5, maxW = Infinity): Model {
  let seed = 4242;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const W = new Map<string, number>();
  let b = 0;
  const pos = rows.filter((r) => r.y).length / rows.length || 0.5;
  const wn = 0.5 / (1 - pos || 0.5);
  const wp = Math.min(0.5 / pos, wn * maxW);
  const order = rows.map((_, i) => i);
  for (let e = 0; e < epochs; e++) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const i of order) {
      const r = rows[i];
      let z = b;
      for (const f of r.f) z += W.get(f) ?? 0;
      const g = (1 / (1 + Math.exp(-z)) - r.y) * (r.y ? wp : wn);
      b -= lr * g * 0.1;
      for (const f of r.f) W.set(f, (W.get(f) ?? 0) * (1 - l2) - lr * g);
    }
  }
  return { b, w: Object.fromEntries(W) };
}

/** Keeps only the features that matter (smaller file), rounded. */
export function slim(m: Model, minAbs = 0.25): Model {
  const w: Record<string, number> = {};
  for (const [k, v] of Object.entries(m.w)) if (Math.abs(v) >= minAbs) w[k] = Math.round(v * 100) / 100;
  return { b: Math.round(m.b * 100) / 100, w };
}
