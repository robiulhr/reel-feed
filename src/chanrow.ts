/**
 * Home's channel row: every channel that has a video under the current filters, in the order of the videos below it
 * (Most viewed starting with a Zack D Films Short = Zack D Films first). Tap channels to see only their videos;
 * the other filters stay on. Loaded with Home, on its own.
 */
import "./chanrow.css";
import { orderChannels } from "./chanorder";
import { chanPick } from "./chanpick";
import { el } from "./dom";
import { fbPagePicUrl } from "./fbdata";
import { feed } from "./feed";
import { chanBy, setChans } from "./filters";
import { feedFilter } from "./rank";
import { state } from "./store";
import type { Channel, Dataset, Short } from "./types";
import { els } from "./view";

const PAGE = 40; // channels drawn at first; more are added as you scroll the row
let shown: Channel[] = [];
let drawn = 0;

/** The round picture, with a letter in it until (or instead of) the picture. Drawn by CSS: it is not part of the name. */
function blank(text: string): HTMLElement {
  const f = el("span", "hc-face");
  f.dataset.l = text;
  return f;
}

function face(c: Channel): HTMLElement {
  const f = blank(c.n.trim().charAt(0).toUpperCase());
  const pic = c.st === "fb" ? fbPagePicUrl(state.fbPages.find((p) => p.key === c.h)?.url ?? "") : c.thumb;
  if (pic) {
    const img = el("img");
    img.alt = "";
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.onerror = () => img.remove(); // its first letter stays
    img.src = pic;
    f.append(img);
  }
  return f;
}

function button(h: string, name: string, f: HTMLElement, label: string): HTMLElement {
  const b = el("button", "hc");
  b.type = "button";
  b.dataset.h = h;
  b.title = name;
  b.setAttribute("aria-label", label);
  b.append(f, el("span", "hc-name", name));
  return b;
}

/** Marks what is picked (without drawing the row again, so it stays where you scrolled it). */
function mark(row: HTMLElement) {
  for (const b of row.querySelectorAll<HTMLElement>(".hc")) {
    const h = b.dataset.h!;
    const on = h ? chanPick.on.includes(h) : !chanPick.on.length;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  }
}

function more(row: HTMLElement) {
  if (drawn >= shown.length) return;
  row.append(...shown.slice(drawn, drawn + PAGE).map((c) => button(c.h.toLowerCase(), c.n, face(c), `Only ${c.n}`)));
  drawn += PAGE;
  mark(row);
}

/** The empty row with its arrows (wide screens), and what a tap does. */
function build(box: HTMLElement): HTMLElement {
  const row = el("div", "hc-row");
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", "Channels with videos under these filters. Tap to see only their videos");
  const arrow = (cls: string, text: string, label: string, dir: number) => {
    const b = el("button", `home-arrow ${cls}`, text);
    b.type = "button";
    b.hidden = true;
    b.setAttribute("aria-label", label);
    b.onclick = () => row.scrollBy({ left: dir * Math.max(160, row.clientWidth * 0.8), behavior: "smooth" });
    return b;
  };
  const prev = arrow("left", "‹", "Scroll channels left", -1);
  const next = arrow("right", "›", "Scroll channels right", 1);
  const edges = () => {
    if (row.scrollLeft + row.clientWidth > row.scrollWidth - 500) more(row);
    prev.hidden = row.scrollLeft < 8;
    next.hidden = row.scrollLeft + row.clientWidth >= row.scrollWidth - 8;
  };
  row.addEventListener("scroll", edges, { passive: true });
  new ResizeObserver(edges).observe(row);
  row.addEventListener("click", (e) => {
    const h = (e.target as HTMLElement).closest<HTMLElement>(".hc")?.dataset.h;
    if (h === undefined) return;
    const on = chanPick.on;
    setChans(!h ? [] : on.includes(h) ? on.filter((x) => x !== h) : [...on, h]);
  });
  box.replaceChildren(prev, row, next);
  return row;
}

/** What Home has on screen. */
interface HomeNow {
  fresh: boolean; // the Shorts row was picked again
  key: () => string; // everything the picks depend on
  pick: (ds: Dataset, n: number) => Short[];
  shorts: Short[];
  long: Dataset | null;
  longItems: Short[];
}
let lastKey = "";

/** The channels to choose from under the other filters (as if none were picked). Undefined = the same as last time. */
function channelsFor({ fresh, key, pick, shorts, long, longItems }: HomeNow): Channel[] | undefined {
  const on = chanPick.on;
  chanPick.on = [];
  try {
    const k = `${feed.ds.generatedAt}|${feed.ds.videos.length}|${long?.generatedAt}|${key()}`;
    if (k === lastKey && !(fresh && !on.length)) return undefined;
    lastKey = k;
    const from = (ds: Dataset, items: Short[], n: number) => ({
      ds,
      items: on.length ? pick(ds, n) : items,
      passes: feedFilter(ds, state),
    });
    const flip = state.rev ? -1 : 1;
    // (Growing: the channels with something growing first, then by views)
    const up = (s: Short) => (state.tab === "trending" && feed.ds.grow && s.gr ? s.gr.k * 1e12 : 0);
    const by = state.tab === "newest" ? (s: Short) => flip * s.p : (s: Short) => up(s) + flip * s.v;
    return orderChannels([from(feed.ds, shorts, 240), ...(long ? [from(long, longItems, 300)] : [])], by);
  } finally {
    chanPick.on = on;
  }
}

/** Draws the row (again). When only the picks changed it stays where you scrolled it. */
export function drawChans(now: HomeNow) {
  const box = els.homeChans;
  const row = box.querySelector<HTMLElement>(".hc-row") ?? build(box);
  const list = channelsFor(now);
  if (list) {
    // a picked channel with nothing under the new filters stays in the row, so it can be taken off
    const have = new Set(list.map((c) => c.h.toLowerCase()));
    const lost = chanPick.on.filter((h) => !have.has(h)).map(chanBy);
    shown = [...lost.filter((c): c is Channel => !!c), ...list];
    drawn = 0;
    row.replaceChildren(button("", "All", blank("All"), "All channels"));
    row.scrollLeft = 0;
    more(row);
    row.dispatchEvent(new Event("scroll")); // the arrows
  }
  mark(row);
  box.classList.toggle("none", !shown.length);
}
