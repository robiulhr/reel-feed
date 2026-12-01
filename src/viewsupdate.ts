/**
 * Facebook's preview text sometimes gives far fewer views than the video really has (it rounds to K and can be
 * way under). So the browser extension lists the added reels that look wrong, you open one, read the real number on
 * Facebook, and the extension sends it here as "#views=<video number>:<views>". It only ever raises a number.
 */
import { compact } from "./dom";
import { act, type ManualVideo, state } from "./store";
import { toast } from "./ui";

const MAX_VIEWS = 5_000_000_000;

/** "#views=<video>:<views>,<video>:<views>…" → the videos and their views; nothing for anything else (all or none). */
export function viewsOf(hash: string): { id: string; n: number }[] {
  const m = /^#views=((?:\d{5,25}:\d{1,10},){0,199}\d{5,25}:\d{1,10})$/.exec(hash);
  if (!m) return [];
  const out = m[1].split(",").map((p) => {
    const [id, n] = p.split(":");
    return { id, n: Number(n) };
  });
  return out.every((u) => u.n > 0 && u.n <= MAX_VIEWS) ? out : [];
}

/** Added reels whose saved views can't be right (none saved, or more reactions than views): what the app and the extension list to check. */
export function suspiciousViews(manual: Pick<ManualVideo, "id" | "t" | "v" | "l">[], max = 200) {
  return manual
    .filter((m) => m.v === 0 || (m.l > 0 && m.l > m.v))
    .sort((a, b) => b.l - a.l)
    .slice(0, max)
    .map((m) => ({ id: m.id, t: m.t.slice(0, 120), v: m.v, l: m.l }));
}

/** Raises saved views (never lowers), one Undo for all of them. */
export function applyViews(list: { id: string; n: number }[]) {
  const done: ManualVideo[] = []; // what each video looked like before
  let same = 0;
  let missing = 0;
  for (const u of list) {
    const m = state.manual.find((x) => x.id === u.id);
    if (!m) missing++;
    else if (u.n <= m.v) same++;
    else {
      done.push(m);
      act({ t: "manEdit", v: { ...m, v: u.n } });
    }
  }
  const undo = {
    label: "Undo",
    run: () => {
      for (const m of done) act({ t: "manEdit", v: m });
    },
  };
  if (list.length === 1) {
    const [u] = list;
    if (missing) return void toast("That video isn't in your library, so nothing was changed");
    if (!done.length)
      return void toast(`Views not changed: ${compact(state.manual.find((x) => x.id === u.id)?.v ?? 0)} is already as much or more`);
    return void toast(`Views updated: ${compact(done[0].v)} → ${compact(u.n)}`, undo, 8000);
  }
  if (!done.length)
    return void toast(`Views not changed: ${same} already as much or more${missing ? `, ${missing} not in your library` : ""}`);
  toast(`Views raised on ${done.length} video${done.length === 1 ? "" : "s"}${same ? ` (${same} already fine)` : ""}`, undo, 8000);
}
