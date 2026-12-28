/**
 * Home: a row of Shorts, then the long videos — all under the same filters (the chips and ⚙ Filters at the top).
 * It is a screen of its own at /home; the swipe feed is one tap away (the Shorts tab, or tapping a Short in the
 * row) and the feed has a ⌂ button back. Nothing plays on Home. A bar at the bottom (thumb reach) holds
 * Home · Shorts · Search · Menu; it slides away while you scroll down and returns when you scroll up.
 *
 * Which Short or long video comes first follows the same ranking as the feed (the For You / Trending / … choice),
 * but the row is picked once per set of filters, so it doesn't reshuffle every time you come back.
 */
import { adTag } from "./adtype";
import { refKey } from "./animref";
import { chanPick } from "./chanpick";
import { loadLong } from "./data";
import { ago, compact, el, growing, viewsDate } from "./dom";
import { chanBy, renderFilterBar } from "./filters";
import { makerLine, openChannelOf, setLongSource } from "./explore";
import { longCardEl } from "./longcard";
import { app, feed, homeHook, playList, resumeFeed, resumeNote } from "./feed";
import { resumable, resumeGet, resumeKey } from "./resume";
import { pool } from "./player";
import { buildQueue, feedFilter } from "./rank";
import { link } from "./links";
import { go, inList, setBase, toPath } from "./router";
import { state } from "./store";
import { toast } from "./ui";
import type { Dataset, Short } from "./types";
import { els, thumb } from "./view";

// ---------- what the app opens on ----------
export type OpenOn = "home" | "feed";
const OPEN_KEY = "rf.openOn";
/** Where the app opens: Home (default) or straight into the Shorts feed. A choice for this device only. */
export const openOn = (): OpenOn => {
  try {
    return localStorage.getItem(OPEN_KEY) === "feed" ? "feed" : "home";
  } catch {
    return "home";
  }
};
export function setOpenOn(v: OpenOn) {
  try {
    localStorage.setItem(OPEN_KEY, v);
  } catch {
    /* storage blocked: the default stays */
  }
}

const ROW_SIZE = 24; // Shorts shown in the row at first; the next ones are added as you scroll it sideways
const ROW_MAX = 240; // how many Shorts the row is filled with at a time; when you reach its end, the next 240 are picked (it never stops until the whole library under your filters has been shown)
const LONG_PAGE = 30;

let longDs: Dataset | null = null;
let longState: "idle" | "loading" | "none" | "ready" = "idle";
let rowItems: Short[] = [];
let rowShown = ROW_SIZE;
let rowDone = false; // the whole library under the filters is already in the row
const rowNow = () => rowItems.slice(0, rowShown); // what the row shows now (Play all and More like this use this)
let longItems: Short[] = [];
let longShown = LONG_PAGE;
let rowKey = "";
let longKey = "";
let savedTop = 0;
let lastTop = 0;

export const isHome = () => !els.home.hidden;
/** A list of Shorts was started from Home: closing it (← or Back) lands on Home, not on the Shorts feed. */
let fromHome = false;

/** Opens a long video by its id (a link to /w/ID, or Back/Forward onto one): Home stays underneath. */
export async function openLongById(id: string) {
  if (!longDs) {
    const ds = await loadLong();
    if (ds) {
      longDs = ds;
      longState = "ready";
    }
  }
  const s = longDs?.videos.find((v) => v.id === id);
  if (!longDs || !s) {
    toast("That video isn't in the library");
    go({ k: "home" }, { replace: true });
    return;
  }
  const list = longItems.some((x) => x.id === id) ? longItems : [s, ...longItems.filter((x) => x.id !== id)];
  const m = await import("./watch");
  m.openWatch({ s, list, ds: longDs });
}

/** A long video opened from somewhere else (a channel page, search): Home goes underneath the player page, so Back lands there. */
export function openLongFrom(s: Short, list: Short[], ds: Dataset) {
  if (!isHome()) showHome();
  void import("./watch").then((m) => m.openWatch({ s, list, ds }));
}

/** The channel page lists a channel's long videos from here, and opens one (loaded when first asked). */
setLongSource(async () => {
  if (!longDs) {
    const ds = await loadLong();
    if (ds) {
      longDs = ds;
      longState = "ready";
    }
  }
  const ds = longDs;
  return ds ? { ds, open: (s, list) => openLongFrom(s, list, ds) } : null;
});

/** Opens a long video on its own player page (loaded when first needed); ⏮ ⏭ follow `list`. */
function openLong(s: Short, list: Short[]) {
  const ds = longDs;
  if (!ds) return;
  void import("./watch").then((m) => m.openWatch({ s, list, ds }));
}

/** "1:02:03" / "42:10". */
export function lengthLabel(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** What the picks depend on besides the data: the ranking choice and the filters. */
const filtersKey = () =>
  [
    state.tab,
    state.rev,
    state.bk,
    state.bkGroup,
    state.win,
    state.minV,
    state.maxV,
    state.lang,
    state.cats.join(),
    state.list,
    refKey(),
    state.src,
    state.size.join(""),
    state.days.join(),
    state.dayMode,
    state.ad,
    Object.keys(state.adFix).length,
    Object.values(state.refFix).join(""), // (a ✓ turned into ✗ counts too)
    state.hidden.length,
    Object.keys(state.catFix).length,
    placeNow()?.n ?? 0,
    chanPick.on.join(),
  ].join("|");

/** Where you got to in Most viewed / Breakouts (the Shorts row carries on from there, like the feed). */
const placeNow = () => {
  if (!resumable(state)) return undefined;
  const r = resumeGet(resumeKey(state));
  return r && r.n >= 3 ? r : undefined;
};

function pick(ds: Dataset, n: number, carryOn = false, exclude?: Set<string>): Short[] {
  if (!ds.videos.length) return [];
  const at = carryOn ? placeNow() : undefined;
  const after = at ? { id: at.id, k: at.k } : undefined;
  // Most viewed and Newest are plain orders: exactly by views / by date (the feed's mixing of channels would break them)
  if (state.tab === "top" || state.tab === "newest") {
    const passes = feedFilter(ds, state);
    const key = state.tab === "top" ? (s: Short) => s.v : (s: Short) => s.p;
    const flip = state.rev ? -1 : 1; // fewest views first / oldest first
    let all = ds.videos.filter(passes).sort((a, b) => flip * (key(b) - key(a)));
    if (after) {
      const i = all.findIndex((s) => s.id === after.id);
      all = i >= 0 ? all.slice(i + 1) : all.filter((s) => key(s) < after.k);
    }
    if (exclude) all = all.filter((s) => !exclude.has(s.id));
    return all.slice(0, n);
  }
  return buildQueue(ds, state, { prevVisit: state.prevVisit, exclude: exclude ?? new Set(), after }, n).items;
}

/**
 * Picks the row and the long list again, each only when its own data or the filters changed (so the row does not
 * reshuffle when the long videos arrive a moment later). Says what changed.
 */
function recompute(): { row: boolean; long: boolean } {
  const f = filtersKey();
  const rk = `${feed.ds.generatedAt}|${feed.ds.videos.length}|${f}`;
  const lk = `${longDs?.generatedAt ?? 0}|${f}`;
  const out = { row: rk !== rowKey, long: lk !== longKey };
  if (out.row) {
    rowKey = rk;
    rowItems = pick(feed.ds, ROW_MAX, true);
    rowDone = false;
    const at = placeNow();
    if (at && rowItems.length) resumeNote(at.n, "Shorts row: ");
    rowShown = ROW_SIZE;
  }
  if (out.long) {
    longKey = lk;
    longItems = longDs ? pick(longDs, 300) : [];
    longShown = LONG_PAGE;
  }
  return out;
}

/**
 * Tapping a Short plays it, then Shorts like it, one after another — not the rest of the row
 * (that is what "▶ Play all" is for). If the library has few like it, the row's other Shorts fill the rest.
 */
function playSimilar(s: Short, rowIndex: number) {
  fromHome = true;
  // channels picked: only their Shorts, in the row's order
  if (chanPick.on.length) return playList(chanPick.on.map((h) => chanBy(h)?.n ?? h).join(", "), rowItems, rowIndex);
  void import("./similar").then((m) => {
    const like = m.similarInLibrary({ ds: feed.ds }, s, 40).map((r) => r.short);
    const seen = new Set([s.id, ...like.map((x) => x.id)]);
    const fill =
      like.length < 8
        ? rowNow()
            .filter((x) => !seen.has(x.id))
            .slice(0, 8 - like.length)
        : [];
    const list = [s, ...like, ...fill];
    if (list.length < 2) return playList("Home", rowNow(), rowIndex);
    playList("More like this", list, 0);
  });
}

/** The channel row on top (chanrow.ts, loaded on its own). `fresh`: the Shorts row was picked again. */
const drawChans = (fresh: boolean) =>
  void import("./chanrow").then((m) => m.drawChans({ fresh, key: filtersKey, pick, shorts: rowItems, long: longDs, longItems }));

// ---------- drawing ----------
function shortCard(s: Short, i: number): HTMLElement {
  const b = link("home-short", toPath({ k: "feed", v: s.id }), () => playSimilar(s, i));
  b.setAttribute("role", "listitem");
  const img = el("img");
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  thumb(img, s.id);
  b.append(
    img,
    el("span", "home-short-t", s.t),
    makerLine(s, feed.ds, "home-short-ch"),
    el("span", "home-short-m", growing(s, feed.ds, state.tab) || viewsDate(s) + adTag(s, state)),
  );
  // (its name is the text on it: title, views)
  return b;
}

function longCard(s: Short, open: () => void = () => openLong(s, longItems)): HTMLElement {
  const ch = longDs?.channels[s.ch];
  return longCardEl({
    id: s.id,
    title: s.t,
    dur: s.d ? lengthLabel(s.d) : "",
    channel: ch?.n ?? "",
    avatar: ch?.thumb,
    rest: `${growing(s, longDs, state.tab) || `${compact(s.v)} views`} · ${ago(s.p)}${adTag(s, state)}`,
    thumb,
    open,
    href: toPath({ k: "watch", v: s.id }),
    openChannel: ch ? () => openChannelOf(app, ch) : undefined,
    channelHref: ch ? toPath({ k: "channel", h: ch.h }) : undefined,
  });
}

const note = (text: string) => el("p", "home-note", text);

/** The cards for Shorts `from` to `to` of the row; with Breakouts "by channel", a small label starts each channel's block. */
function cardsOf(from: number, to: number): HTMLElement[] {
  const block = state.tab === "popular" && state.bkGroup;
  const out: HTMLElement[] = [];
  for (let i = from; i < to && i < rowItems.length; i++) {
    const s = rowItems[i];
    if (block && (i === 0 || rowItems[i - 1].ch !== s.ch)) {
      let n = 0;
      while (rowItems[i + n]?.ch === s.ch) n++;
      const name = feed.ds.channels[s.ch]?.n ?? "";
      const sep = el("span", "home-sep", `${name} · ${n}`);
      sep.setAttribute("role", "presentation");
      out.push(sep);
    }
    out.push(shortCard(s, i));
  }
  return out;
}

function drawRow() {
  if (!rowItems.length) {
    els.homeRow.replaceChildren(note(feed.ds.videos.length ? "No Shorts match these filters." : "Loading Shorts…"));
    els.homeSeeAll.hidden = true;
    return;
  }
  els.homeSeeAll.hidden = false;
  rowObs?.disconnect();
  els.homeRow.replaceChildren(...cardsOf(0, rowShown));
  watchRowEnd();
}

/** More Shorts for the end of the row: the next batch after the ones already in it. False when there are no more. */
function growRow(): boolean {
  if (rowDone) return false;
  const have = new Set(rowItems.map((s) => s.id));
  const more = pick(feed.ds, ROW_MAX, true, have).filter((s) => !have.has(s.id));
  if (!more.length) {
    rowDone = true;
    return false;
  }
  rowItems.push(...more);
  return true;
}

/** Adds cards to the row up to number `to` (and more Shorts to pick from when the end is near). */
function appendRow(to: number) {
  rowObs?.disconnect();
  els.homeRow.querySelector(".home-row-end")?.remove();
  while (rowItems.length < to && growRow());
  const from = rowShown;
  rowShown = Math.min(to, rowItems.length);
  if (rowShown > from) els.homeRow.append(...cardsOf(from, rowShown));
  watchRowEnd();
  arrows();
}

/** The Shorts row grows by itself: when you near its right end, the next Shorts are added (like the long list below). */
let rowObs: IntersectionObserver | null = null;
function watchRowEnd() {
  if (rowDone && rowItems.length <= rowShown) return;
  const end = el("div", "home-row-end");
  end.setAttribute("aria-hidden", "true");
  els.homeRow.append(end);
  rowObs = new IntersectionObserver(
    (hits) => {
      if (hits.some((h) => h.isIntersecting)) appendRow(rowShown + ROW_SIZE);
    },
    { root: els.homeRow, rootMargin: "0px 500px 0px 0px" },
  );
  rowObs.observe(end);
}

/** "Skip ahead": jumps the row `n` Shorts forward (a negative `n`: back) from where it is scrolled to now. */
function skipAhead(n: number) {
  const row = els.homeRow;
  const cards = row.querySelectorAll<HTMLElement>(".home-short");
  if (cards.length < 2) return;
  // where the row is now: the first Short at or after the left edge (labels between channel blocks are not counted)
  const base = cards[0].offsetLeft;
  let cur = 0;
  while (cur < cards.length - 1 && cards[cur].offsetLeft - base + 4 < row.scrollLeft) cur++;
  const want = cur + n;
  const target = Math.max(0, want);
  if (rowShown <= target) appendRow(target + ROW_SIZE);
  const all = row.querySelectorAll<HTMLElement>(".home-short");
  const at = Math.min(target, all.length - 1);
  row.scrollTo({ left: all[at].offsetLeft - cards[0].offsetLeft, behavior: "auto" });
  const stop = n > 0 ? at < target : want < 0; // ran into the end / the start of the row
  toast(
    stop
      ? n > 0
        ? "That's the end of the row"
        : "Back at the start of the row"
      : n > 0
        ? `Skipped ${n} Shorts`
        : `Went back ${-n} Shorts`,
  );
}

/** Long videos you started and did not finish (the places kept on this device), the latest first. */
function drawCont() {
  const ds = longDs;
  let pos: Record<string, [number, number]> = {};
  try {
    pos = JSON.parse(localStorage.getItem("rf.pos") || "{}") || {};
  } catch {
    /* storage blocked: nothing to continue */
  }
  const items = ds
    ? ds.videos
        .filter((s) => {
          const p = pos[s.id]?.[0] ?? 0;
          if (chanPick.on.length && !chanPick.on.includes(ds.channels[s.ch]?.h.toLowerCase())) return false;
          return p > 5 && (!s.d || p < s.d - 15) && ds.channels[s.ch]?.st !== "removed";
        })
        .sort((a, b) => (pos[b.id]?.[1] ?? 0) - (pos[a.id]?.[1] ?? 0))
        .slice(0, 12)
    : [];
  els.homeCont.hidden = !items.length;
  els.homeContRow.replaceChildren(
    ...items.map((s) => {
      const c = longCard(s, () => openLong(s, items));
      c.setAttribute("role", "listitem");
      const at = pos[s.id]?.[0] ?? 0;
      if (s.d) {
        const bar = el("span", "hl-prog");
        bar.style.width = `${Math.min(100, Math.round((at / s.d) * 100))}%`;
        c.querySelector(".hl-thumb")?.append(bar);
      }
      return c;
    }),
  );
}

function drawLong() {
  const box = els.homeLong;
  if (longState === "loading") return box.replaceChildren(note("Loading long videos…"));
  if (longState === "none")
    return box.replaceChildren(note("Long videos from your channels will appear here after the next daily update."));
  if (!longItems.length) return box.replaceChildren(note("No long videos match these filters."));
  moreObs?.disconnect();
  box.replaceChildren(...longItems.slice(0, longShown).map((s) => longCard(s)));
  watchEnd();
}

/** The list grows by itself: when you near its end, the next videos are added (no button to tap). */
let moreObs: IntersectionObserver | null = null;
function watchEnd() {
  if (longItems.length <= longShown) return;
  const end = el("div", "home-end");
  end.setAttribute("aria-hidden", "true");
  els.homeLong.append(end);
  moreObs = new IntersectionObserver(
    (hits) => {
      if (!hits.some((h) => h.isIntersecting)) return;
      moreObs?.disconnect();
      end.remove();
      const from = longShown;
      longShown += LONG_PAGE;
      els.homeLong.append(...longItems.slice(from, longShown).map((s) => longCard(s)));
      watchEnd();
    },
    { root: els.homeScroll, rootMargin: "800px 0px" },
  );
  moreObs.observe(end);
}

/** The topics whose reminder is on (the card's code only loads when there is one). */
function drawRemind() {
  const on = state.topics.some((t) => t.rm && t.st !== "made");
  els.homeRemind.hidden = !on;
  if (on) void import("./reminders").then((m) => m.renderReminderCard(els.homeRemind));
  else els.homeRemind.replaceChildren();
}

/** Draws Home (again). Cheap when nothing changed. */
export function renderHome() {
  if (!isHome()) return;
  drawRemind();
  drawCont();
  const changed = recompute();
  drawChans(changed.row);
  if (changed.row) drawRow();
  if (changed.long) drawLong();
  if (changed.row) {
    els.homeScroll.scrollTop = 0; // new filters: start from the top
    savedTop = 0;
  }
  arrows();
}

function ensureLong() {
  if (longState !== "idle" && longState !== "none") return;
  longState = "loading";
  drawLong();
  const arrived = (ds: Dataset | null) => {
    if (ds) longDs = ds;
    longState = longDs ? "ready" : "none";
    if (!isHome()) return;
    const before = longKey;
    renderHome(); // only the long list is drawn again (the row keeps its picks)
    if (before === longKey) drawLong(); // nothing new to pick, but the "loading" note must go
  };
  void loadLong(arrived).then(arrived);
}

/** Which rail/bar button shows as the current page. */
function markRail(go: "home" | "shorts") {
  for (const b of els.tabbar.querySelectorAll<HTMLButtonElement>("button[data-go]")) {
    if (b.dataset.go === go) b.setAttribute("aria-current", "page");
    else if (b.dataset.go === "home" || b.dataset.go === "shorts") b.removeAttribute("aria-current");
  }
}

// ---------- showing and hiding ----------
const layout = () => els.shell.parentElement as HTMLElement;

export function showHome() {
  const wasOpen = isHome();
  fromHome = false;
  layout().classList.add("is-home");
  els.home.hidden = false;
  els.tabbar.hidden = false;
  homeHook.open = true;
  markRail("home");
  if (!wasOpen) pool.pause(); // nothing plays behind Home
  els.tabbar.classList.remove("tb-hide");
  renderHome();
  if (!wasOpen) renderFilterBar(); // the ad-type chips: several on Home, one in the Shorts player
  if (!wasOpen) {
    els.homeScroll.scrollTop = savedTop; // a hidden screen forgets where it was scrolled to
    lastTop = savedTop;
  }
  ensureLong();
}

/** Leaves Home without starting anything (a Short is about to be played, or a page opens). */
export function leaveHome() {
  if (!isHome()) return;
  savedTop = els.homeScroll.scrollTop;
  layout().classList.remove("is-home");
  els.home.hidden = true;
  els.tabbar.hidden = true; // (on wide screens the rail stays visible beside the feed: see style.css)
  homeHook.open = false;
  markRail("shorts");
  renderFilterBar();
}

/** The Shorts tab: back to the swipe feed where it was. */
export function openShortsFeed() {
  fromHome = false;
  leaveHome();
  resumeFeed();
}

// ---------- row arrows (wide screens) and the bottom bar ----------
function arrows() {
  const r = els.homeRow;
  const wide = r.scrollWidth > r.clientWidth + 4;
  els.homeRowPrev.hidden = !wide || r.scrollLeft < 8;
  els.homeRowNext.hidden = !wide || r.scrollLeft + r.clientWidth >= r.scrollWidth - 8;
}

// ---------- refresh: pull down at the top (touch), or the ↻ button ----------
let pulling = false;
async function refreshHome() {
  if (pulling) return;
  pulling = true;
  els.homeRefresh.disabled = true;
  els.homePull.classList.add("spin");
  try {
    const { refreshFeed } = await import("./controls");
    await refreshFeed(); // looks for newer Shorts and starts a fresh pick
    rowKey = "";
    longKey = ""; // pick the row and the long list again, even if nothing new arrived
    void loadLong((ds) => {
      if (ds) longDs = ds;
      if (isHome()) renderHome();
    }).then((ds) => {
      if (ds) longDs = ds;
      if (isHome()) renderHome();
    });
    renderHome();
  } finally {
    pulling = false;
    els.homeRefresh.disabled = false;
    els.homePull.classList.remove("spin");
    els.homePull.style.transform = "";
    els.homePull.style.opacity = "";
  }
}

function bindPull() {
  const sc = els.homeScroll;
  const pull = els.homePull;
  let y0 = -1;
  let dy = 0;
  sc.addEventListener(
    "touchstart",
    (e) => {
      y0 = sc.scrollTop <= 0 && !pulling ? e.touches[0].clientY : -1;
      dy = 0;
    },
    { passive: true },
  );
  sc.addEventListener(
    "touchmove",
    (e) => {
      if (y0 < 0) return;
      dy = Math.max(0, e.touches[0].clientY - y0);
      if (dy <= 0 || sc.scrollTop > 0) return;
      const shown = Math.min(dy * 0.5, 72);
      pull.style.transform = `translateY(${shown - 44}px) rotate(${shown * 4}deg)`;
      pull.style.opacity = String(Math.min(1, shown / 48));
    },
    { passive: true },
  );
  const end = () => {
    if (y0 >= 0 && dy * 0.5 >= 56) void refreshHome();
    else {
      pull.style.transform = "";
      pull.style.opacity = "";
    }
    y0 = -1;
    dy = 0;
  };
  sc.addEventListener("touchend", end, { passive: true });
  sc.addEventListener("touchcancel", end, { passive: true });
}

export function initHome() {
  els.homeRefresh.onclick = () => void refreshHome();
  bindPull();
  markRail("shorts"); // until Home shows, the rail (wide screens) marks the Shorts feed
  setBase(() => (isHome() || fromHome ? { k: "home" } : { k: "feed" }));
  homeHook.refresh = () => renderHome();
  homeHook.leave = () => {
    leaveHome();
    go({ k: "feed" }, { replace: true, list: inList() }); // the address follows what's on screen (a list stays a list: ← and Back still lead here)
  };
  els.homeSeeAll.onclick = () => {
    if (!rowItems.length) return;
    fromHome = true;
    playList("Home", rowNow(), 0);
  };
  els.homeSkipBtn.onclick = () => void import("./skipahead").then((m) => m.toggleSkipBar(els.homeSkipBar, els.homeSkipBtn, skipAhead));
  els.homeBtn.onclick = () => {
    go({ k: "home" });
    showHome();
  };
  const step = () => Math.max(160, Math.round(els.homeRow.clientWidth * 0.8));
  els.homeRowPrev.onclick = () => els.homeRow.scrollBy({ left: -step(), behavior: "smooth" });
  els.homeRowNext.onclick = () => els.homeRow.scrollBy({ left: step(), behavior: "smooth" });
  els.homeRow.addEventListener("scroll", arrows, { passive: true });
  window.addEventListener("resize", arrows);

  els.tabbar.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-go]");
    if (!b) return;
    switch (b.dataset.go) {
      case "home":
        if (isHome()) els.homeScroll.scrollTo({ top: 0, behavior: "smooth" });
        else {
          go({ k: "home" }); // the wide-screen rail is also beside the Shorts feed
          showHome();
        }
        break;
      case "shorts":
        if (isHome()) {
          go({ k: "feed" });
          openShortsFeed();
        }
        break;
      case "search":
        els.searchBtn.click();
        break;
      case "menu":
        els.menuBtn.click();
        break;
    }
  });

  els.searchBar.onclick = () => els.searchBtn.click(); // the search bar on top of Home opens the same Search page

  // the bar slides away while you scroll down (more room for the videos) and comes back when you scroll up
  els.homeScroll.addEventListener(
    "scroll",
    () => {
      const top = els.homeScroll.scrollTop;
      if (top > lastTop + 12 && top > 80) {
        els.tabbar.classList.add("tb-hide");
        els.searchBar.parentElement?.classList.add("sb-hide");
      } else if (top < lastTop - 8 || top < 40) {
        els.tabbar.classList.remove("tb-hide");
        els.searchBar.parentElement?.classList.remove("sb-hide");
      }
      lastTop = top;
    },
    { passive: true },
  );
}
