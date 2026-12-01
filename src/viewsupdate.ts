/**
 * Facebook's preview text sometimes gives far fewer views than the video really has (it rounds to K and can be
 * way under). So the browser extension lists the added reels that look wrong, you open one, read the real number on
 * Facebook, and the extension sends it here as "#views=<video number>:<views>". It only ever raises a number.
 */
import { compact } from "./dom";
import { act, type ManualVideo, state } from "./store";
import { toast } from "./ui";

const MAX_VIEWS = 5_000_000_000;

/** "#views=1886096802748778:1200000" → the video and its views; null for anything else. */
export function viewsOf(hash: string): { id: string; n: number } | null {
  const m = /^#views=(\d{5,25}):(\d{1,10})$/.exec(hash);
  if (!m) return null;
  const n = Number(m[2]);
  return n > 0 && n <= MAX_VIEWS ? { id: m[1], n } : null;
}

/** Added reels whose saved views can't be right (none saved, or more reactions than views): what the app and the extension list to check. */
export function suspiciousViews(manual: Pick<ManualVideo, "id" | "t" | "v" | "l">[], max = 200) {
  return manual
    .filter((m) => m.v === 0 || (m.l > 0 && m.l > m.v))
    .sort((a, b) => b.l - a.l)
    .slice(0, max)
    .map((m) => ({ id: m.id, t: m.t.slice(0, 120), v: m.v, l: m.l }));
}

/** Raises one video's saved views (never lowers), with an Undo. */
export function applyViews(u: { id: string; n: number }) {
  const m = state.manual.find((x) => x.id === u.id);
  if (!m) return void toast("That video isn't in your library, so nothing was changed");
  if (u.n <= m.v) return void toast(`Views not changed: ${compact(m.v)} is already as much or more`);
  const before = m;
  act({ t: "manEdit", v: { ...m, v: u.n } });
  toast(`Views updated: ${compact(before.v)} → ${compact(u.n)}`, { label: "Undo", run: () => act({ t: "manEdit", v: before }) }, 8000);
}
