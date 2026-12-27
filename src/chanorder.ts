/** The order of Home's channel row (apart from drawing it, so it can be tested on its own). */
import type { Channel, Dataset, Short } from "./types";

/** One kind of video on Home: its library, the videos as shown (in order), and the test that the filters make. */
export interface ChanSource {
  ds: Dataset;
  items: Short[];
  passes: (s: Short) => boolean;
}

/**
 * The channels with videos under the filters. First by where their first video comes in the shown lists, then (for the
 * ones further down than what is picked so far) by their best video. Shorts and long videos take turns, Shorts first.
 */
export function orderChannels(sources: ChanSource[], score: (s: Short) => number): Channel[] {
  const lists = sources.map(({ ds, items, passes }) => {
    const order = new Set(items.map((s) => s.ch));
    const best = new Map<number, number>();
    for (const s of ds.videos) {
      if (order.has(s.ch)) continue;
      const v = score(s);
      if (v > (best.get(s.ch) ?? -Infinity) && passes(s)) best.set(s.ch, v);
    }
    for (const [ch] of [...best].sort((a, b) => b[1] - a[1])) order.add(ch);
    return [...order].map((i) => ds.channels[i]).filter(Boolean);
  });
  const out = new Map<string, Channel>();
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++)
    for (const l of lists) if (l[i] && !out.has(l[i].h.toLowerCase())) out.set(l[i].h.toLowerCase(), l[i]);
  return [...out.values()];
}
