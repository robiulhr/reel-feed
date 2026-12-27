/** The page's fixed elements (from index.html) and small visual feedback helpers. */
import { byId as $ } from "./dom";
import { fbThumbUrl } from "./fbdata";
import { isFbId } from "./store";

export const els = {
  frame: $("frame"),
  track: $("track"),
  players: $("players"),
  peekPrev: $<HTMLImageElement>("peekPrev"),
  peekNext: $<HTMLImageElement>("peekNext"),
  poster: $<HTMLImageElement>("poster"),
  tap: $("tap"),
  centerIcon: $("centerIcon"),
  spinner: $("spinner"),
  skipHint: $("skipHint"),
  speedHint: $("speedHint"),
  progress: $("progress"),
  volPop: $("volPop"),
  scrubTime: $("scrubTime"),
  banner: $<HTMLButtonElement>("banner"),
  tips: $("tips"),
  tipsOk: $<HTMLButtonElement>("tipsOk"),
  tabs: $("tabs"),
  filtBtn: $<HTMLButtonElement>("filtBtn"),
  chips: $("chips"),
  top: document.querySelector<HTMLElement>(".top")!,
  mix: $("mix"),
  mixSize: $("mixSize"),
  mixNote: $("mixNote"),
  mixChip: $<HTMLButtonElement>("mixChip"),
  mixLabel: $("mixLabel"),
  searchBtn: $<HTMLButtonElement>("searchBtn"),
  searchBar: $<HTMLButtonElement>("searchBar"),
  sortChip: $<HTMLButtonElement>("sortChip"),
  sortLabel: $("sortLabel"),
  sortMenu: $("sortMenu"),
  refreshBtn: $<HTMLButtonElement>("refreshBtn"),
  firstBtn: $<HTMLButtonElement>("firstBtn"),
  revBtn: $<HTMLButtonElement>("revBtn"),
  homeRev: $<HTMLButtonElement>("homeRev"),
  homeGroup: $<HTMLButtonElement>("homeGroup"),
  groupBtn: $<HTMLButtonElement>("groupBtn"),
  homeFirst: $<HTMLButtonElement>("homeFirst"),
  menuBtn: $<HTMLButtonElement>("menuBtn"),
  muteBtn: $<HTMLButtonElement>("muteBtn"),
  saveBtn: $<HTMLButtonElement>("saveBtn"),
  noteBtn: $<HTMLButtonElement>("noteBtn"),
  topicBtn: $<HTMLButtonElement>("topicBtn"),
  shareBtn: $<HTMLButtonElement>("shareBtn"),
  moreBtn: $<HTMLButtonElement>("moreBtn"),
  moreSheet: $("moreSheet"),
  fsBtn: $<HTMLButtonElement>("fsBtn"),
  page: $("page"),
  pageTitle: $("pageTitle"),
  pageBody: $("pageBody"),
  pageClose: $<HTMLButtonElement>("pageClose"),
  ctxBar: $("ctxBar"),
  ctxBack: $<HTMLButtonElement>("ctxBack"),
  ctxTitle: $("ctxTitle"),
  ctxSub: $("ctxSub"),
  row1: document.querySelector<HTMLElement>(".row1")!,
  row2: document.querySelector<HTMLElement>(".row2")!,
  chThumb: $<HTMLImageElement>("chThumb"),
  chName: $<HTMLAnchorElement>("chName"),
  badge: $("badge"),
  title: $("title"),
  meta: $("meta"),
  bar: $("bar"),
  empty: $("empty"),
  panel: $("panel"),
  panelTitle: $("panelTitle"),
  panelBack: $<HTMLButtonElement>("panelBack"),
  panelBody: $("panelBody"),
  closePanel: $<HTMLButtonElement>("closePanel"),
  prevBtn: $<HTMLButtonElement>("prevBtn"),
  nextBtn: $<HTMLButtonElement>("nextBtn"),
  homeBtn: $<HTMLButtonElement>("homeBtn"),
  home: $("home"),
  homeScroll: $("homeScroll"),
  homeChans: $("homeChans"),
  homeRow: $("homeRow"),
  homeRowPrev: $<HTMLButtonElement>("homeRowPrev"),
  homeRowNext: $<HTMLButtonElement>("homeRowNext"),
  homeSeeAll: $<HTMLButtonElement>("homeSeeAll"),
  homeSkipBtn: $<HTMLButtonElement>("homeSkipBtn"),
  homeSkipBar: $("homeSkipBar"),
  homeRefresh: $<HTMLButtonElement>("homeRefresh"),
  homePull: $("homePull"),
  homeLong: $("homeLong"),
  homeRemind: $("homeRemind"),
  homeCont: $("homeCont"),
  homeContRow: $("homeContRow"),
  tabbar: $("tabbar"),
  shell: document.querySelector<HTMLElement>(".shell")!,
};

// ---------- banner (new Shorts / offline / new app version) ----------
let bannerAction: (() => void) | null = null;
export function banner(msg: string | null, onTap?: () => void) {
  els.banner.hidden = !msg;
  els.banner.textContent = msg ?? "";
  bannerAction = onTap ?? null;
  els.banner.classList.toggle("tappable", !!onTap);
}
els.banner.onclick = () => bannerAction?.();

export function flashIcon(symbol: string, pop = false) {
  els.centerIcon.textContent = symbol;
  els.centerIcon.className = `center-icon ${pop ? "pop" : "show"}`;
  if (pop) setTimeout(() => (els.centerIcon.className = "center-icon"), 600);
}

let spinTimer: number | undefined;
/** Show the loading spinner only if loading takes a moment (no flicker on fast loads). */
export function showSpinner(on: boolean) {
  clearTimeout(spinTimer);
  if (on) spinTimer = window.setTimeout(() => (els.spinner.hidden = false), 450);
  else els.spinner.hidden = true;
}

export function showEmpty(html: string) {
  els.empty.innerHTML = html;
  els.empty.hidden = false;
}

/** Thumbnail: big vertical one for the poster on good connections; small (~15 KB) everywhere else. */
export function setThumb(img: HTMLImageElement, id: string, big: boolean) {
  if (isFbId(id)) {
    // an added Facebook video: its current thumbnail via the app's server (none → a plain dark card)
    img.onerror = () => {
      img.onerror = null;
      img.removeAttribute("src");
    };
    img.src = fbThumbUrl(id);
    return;
  }
  const small = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  img.onerror = big
    ? () => {
        img.onerror = null;
        img.src = small;
      }
    : null;
  img.src = big ? `https://i.ytimg.com/vi/${id}/oar2.jpg` : small;
}
export const thumb = (img: HTMLImageElement, id: string) => setThumb(img, id, false);
