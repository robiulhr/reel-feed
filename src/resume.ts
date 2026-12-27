/**
 * Where you got to in Most viewed and Breakouts. Those two lists start the same every time, so the place you reached
 * (per order and filters) is kept on this device, and the feed carries on from there next time instead of from #1.
 */
import { chanPick } from "./chanpick";
import type { State } from "./store";

const KEY = "rf.resume";
export interface Resume {
  id: string; // the furthest Short you reached
  n: number; // its place in the list (#212)
  k: number; // its score (views, or the breakout ratio): finds the place again if that Short is gone
  at: number;
}

/** One entry per order + filters. */
export const resumeKey = (st: State) =>
  [
    st.tab,
    st.win,
    st.minV,
    st.maxV,
    st.lang,
    st.cats.join(","),
    st.list,
    st.src === "all" ? "" : st.src,
    st.src === "fb" || st.size.length === 3 ? "" : st.size.join(""),
    ...chanPick.on,
    st.days.length ? `${st.days.join(",")}${st.dayMode === "past" ? "!" : ""}` : "",
  ].join("|");
/** (Not while channels are picked in Home's channel row: that is a list of its own, from #1.) */
export const resumable = (st: State) =>
  !chanPick.on.length && ((st.tab === "top" && !st.rev) || (st.tab === "popular" && st.bk === "score" && !st.bkGroup));

function load(): Record<string, Resume> {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || "{}");
    return o && typeof o === "object" ? o : {};
  } catch {
    return {};
  }
}
function save(all: Record<string, Resume>) {
  try {
    const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at);
    for (const k of keys.slice(40)) delete all[k]; // the 40 most recent
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage full or blocked: you just start from the top next time */
  }
}

export const resumeGet = (key: string): Resume | undefined => load()[key];

/** Keeps the place only when it is further than the one already kept. */
export function resumeSet(key: string, r: Resume) {
  const all = load();
  if (all[key] && all[key].n >= r.n) return;
  all[key] = r;
  save(all);
}

export function resumeClear(key: string) {
  const all = load();
  if (!(key in all)) return;
  delete all[key];
  save(all);
}
