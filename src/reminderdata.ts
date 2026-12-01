/**
 * Reminders on topics ("make the year-overview video by 31 December"). Pure rules, so the page, the Home card and
 * the tests mean the same thing. A reminder is *active* from `from` days before the day until the topic is Made
 * (it keeps going after the day, as overdue). It nags again every `every` days.
 */
import type { Reminder, Topic } from "./topicdata";

const pad = (n: number) => String(n).padStart(2, "0");
/** Your calendar day, "2026-12-01". */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayNum = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
};
/** Whole days from `today` to `day` (negative = it has passed). */
export const daysUntil = (day: string, today = localDay()) => dayNum(day) - dayNum(today);

/** The last day of this month / this year / a week from now, as days to pick quickly. */
export const quickDays = (from = new Date()) => ({
  month: localDay(new Date(from.getFullYear(), from.getMonth() + 1, 0)),
  year: localDay(new Date(from.getFullYear(), 11, 31)),
  week: localDay(new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7)),
});

/** "due in 12 days", "due today", "3 days overdue". */
export function whenText(left: number): string {
  if (left === 0) return "due today";
  if (left === 1) return "due tomorrow";
  if (left > 1) return `due in ${left} days`;
  return left === -1 ? "1 day overdue" : `${-left} days overdue`;
}

/** "31 Dec 2026". */
export const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** How the reminder reads in one line. */
export function describe(r: Reminder): string {
  const start = r.from >= 365 ? "from now" : r.from === 0 ? "on the day" : `from ${r.from} days before`;
  const every = r.every === 1 ? "every day" : `every ${r.every} days`;
  return `Reminds you ${start}, ${every}, until it's Made`;
}

export interface Due {
  t: Topic & { rm: Reminder };
  left: number; // days to the day (negative = overdue)
}
/** The topics whose reminder is on right now, the most urgent first. */
export function activeReminders(topics: Topic[], today = localDay()): Due[] {
  const out: Due[] = [];
  for (const t of topics) {
    if (!t.rm || t.st === "made") continue;
    const left = daysUntil(t.rm.due, today);
    if (left <= t.rm.from) out.push({ t: t as Due["t"], left });
  }
  return out.sort((a, b) => a.left - b.left);
}

/** Of those, the ones to say something about now: never said, or the last time was `every` or more days ago. */
export function toNag(list: Due[], lastSaid: Record<string, string>, today = localDay()): Due[] {
  return list.filter((d) => {
    const last = lastSaid[d.t.id];
    return !last || daysUntil(today, last) >= d.t.rm.every; // days since it was last said
  });
}
