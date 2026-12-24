import type { Dataset } from "./types";

/** Your answers as lines "id, channel, yes/no, title" (scripts/train-ref.ts reads them). Videos no longer in the library are left out. */
export function answersFile(sets: Dataset[], fix: Record<string, 0 | 1>): { text: string; n: number } {
  const lines = new Map<string, string>();
  for (const d of sets)
    for (const s of d.videos)
      if (s.id in fix && !lines.has(s.id))
        lines.set(s.id, [s.id, d.channels[s.ch]?.h ?? "", fix[s.id] ? "yes" : "no", s.t.replace(/\s+/g, " ")].join("\t"));
  return { text: ["id\tchannel\tbelongs\ttitle", ...lines.values()].join("\n"), n: lines.size };
}
