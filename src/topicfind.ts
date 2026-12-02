/** Finding and ordering topics on the Topics page (kept apart from topicdata.ts so the main file stays small: only this page loads it). */
import type { Topic } from "./topicdata";

// ---------- finding and ordering (the topics page) ----------
export type TopicSort = "updated" | "name" | "due" | "videos";
export const SORTS: [TopicSort, string][] = [
  ["updated", "Recently updated"],
  ["name", "Name A–Z"],
  ["due", "Due date"],
  ["videos", "Most videos"],
];

/** Every label in use, most used first. */
export function allLabels(topics: Topic[]): string[] {
  const n = new Map<string, number>();
  for (const t of topics) for (const l of t.lb ?? []) n.set(l, (n.get(l) ?? 0) + 1);
  return [...n.keys()].sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0) || a.localeCompare(b));
}

/** Does it match what was typed (every word, in the name, why, search words, labels or notes) and the chosen label? */
export function matchesTopic(t: Topic, q: string, label = ""): boolean {
  if (label && !(t.lb ?? []).includes(label)) return false;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [t.name, t.why, ...t.kw, ...(t.lb ?? []), ...t.notes.map((n) => n.x)].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** A sorted copy. "Due date": soonest first, the ones with no day last; ties keep the newest first. */
export function sortTopics(list: Topic[], how: TopicSort): Topic[] {
  const out = [...list];
  const byUp = (a: Topic, b: Topic) => b.up - a.up;
  if (how === "name") out.sort((a, b) => a.name.localeCompare(b.name) || byUp(a, b));
  else if (how === "videos") out.sort((a, b) => b.vids.length - a.vids.length || byUp(a, b));
  else if (how === "due") out.sort((a, b) => (a.rm?.due ?? "9999").localeCompare(b.rm?.due ?? "9999") || byUp(a, b));
  else out.sort(byUp);
  return out.sort((a, b) => Number(!!b.pn) - Number(!!a.pn)); // starred first (the sort is stable: the order above stays inside each group)
}

/** The topics under each label, for "Group by label". A topic with two labels is under both; the rest are under "". */
export function groupByLabel(list: Topic[]): { label: string; topics: Topic[] }[] {
  const by = new Map<string, Topic[]>();
  for (const t of list) for (const l of t.lb?.length ? t.lb : [""]) by.set(l, [...(by.get(l) ?? []), t]);
  const labels = [...by.keys()].filter(Boolean).sort((a, b) => (by.get(b)?.length ?? 0) - (by.get(a)?.length ?? 0) || a.localeCompare(b));
  return [...labels, ...(by.has("") ? [""] : [])].map((label) => ({ label, topics: by.get(label) ?? [] }));
}
