/**
 * The feed's filters, phone-first:
 * - top bar: [⚙ Filters] + one short row of quick chips (All · your active filters · the biggest main categories · More)
 * - Filters sheet: time range, views, language and every main category with its topics (with counts), applied with
 *   "Show N Shorts". Tapping a main category picks all its topics; each topic can also be picked on its own.
 */
import {
  ANIMREF_ID,
  FORMATS,
  MODE_LABEL,
  nextFormat,
  nextMode,
  nextRegion,
  REGIONS,
  refFormat,
  refKey,
  refMode,
  refRegion,
  setRefFormat,
  setRefMode,
  setRefRegion,
} from "./animref";
import { adLabel, QUICK_ADS } from "./adtype";
import { chanPick } from "./chanpick";
import { CATEGORIES, type CatId, catInfo, GROUPS, type GroupId, groupCats, groupOf, isPersonalGroup, type Lang } from "./categories";
import { longNow } from "./data";
import { el } from "./dom";
import { app, feed, resetFeed } from "./feed";
import { feedFilter, videoCats } from "./rank";
import { resumable } from "./resume";
import { persist, type Size, type Src, state, VIEW_BANDS } from "./store";
import type { Dataset, Win } from "./types";
import { confirmDialog, toast } from "./ui";
import { listById, listLabel, listSize, manageLists } from "./lists";
import { els } from "./view";

export const WINS: [Win, string][] = [
  ["all", "All time"],
  ["365", "1 year"],
  ["90", "3 months"],
  ["30", "30 days"],
  ["7", "7 days"],
  ["1", "Today"],
];
/** Views choices, as text (the filter stores the numbers): key is "fewest-most", 0 = no limit. */
const bandText = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000}M` : `${n / 1000}K`);
export const VIEW_OPTS: [string, string][] = VIEW_BANDS.map(([a, b]) => [
  `${a}-${b}`,
  !a && !b ? "Any views" : b ? `${bandText(a)}–${bandText(b)}` : `${bandText(a)}+`,
]);
export const LANG_OPTS: [Lang | "all", string][] = [
  ["all", "All"],
  ["bn", "বাংলা"],
  ["en", "English"],
  ["hi", "हिन्दी/اردو"],
];
/** How many category chips sit in the top bar (the rest are one tap away under More). */
const QUICK = 5;

type Draft = { win: Win; minV: number; maxV: number; lang: Lang | "all"; cats: CatId[]; list: string; src: Src; chans?: string[] };
const isIslamic = (c: CatId) => isPersonalGroup(groupOf(c));

/** Islamic/Learn and other topics don't mix: picking one kind starts a fresh pick. */
function addCats(cats: CatId[], add: CatId[]): CatId[] {
  if (cats.length && isIslamic(add[0]) !== isIslamic(cats[0])) return [...add];
  return [...cats, ...add.filter((c) => !cats.includes(c))];
}
export function toggleCat(cats: CatId[], cat: CatId): CatId[] {
  return cats.includes(cat) ? cats.filter((c) => c !== cat) : addCats(cats, [cat]);
}
/** A main category: all its topics on, or (when all are already on) all off. */
export function toggleGroup(cats: CatId[], g: GroupId): CatId[] {
  const sub = groupCats(g);
  return sub.every((c) => cats.includes(c)) ? cats.filter((c) => !sub.includes(c)) : addCats(cats, sub);
}
export const groupState = (cats: CatId[], g: GroupId): "all" | "some" | "none" => {
  const n = groupCats(g).filter((c) => cats.includes(c)).length;
  return n === 0 ? "none" : n === groupCats(g).length ? "all" : "some";
};

/** Shorts per topic and per main category (any of the Short's categories) for a time range + views + language. */
function counts(d: Pick<Draft, "win" | "minV" | "maxV" | "lang" | "list" | "src" | "chans">) {
  const f = {
    ...state,
    win: d.win,
    minV: d.minV,
    maxV: d.maxV,
    lang: d.lang,
    src: d.src,
    list: d.list,
    cats: [...CATEGORIES.map((c) => c.id)],
  };
  const cat = new Map<CatId, number>();
  const group = new Map<GroupId, number>();
  // the filters rule Home's long videos too, so they are counted with the Shorts
  const sets = [feed.ds, longNow()].filter((x): x is Dataset => !!x);
  for (const ds of sets) {
    const pass = feedFilter(ds, f, d.chans);
    for (const s of ds.videos) {
      if (!pass(s)) continue;
      const ks = videoCats(s, state);
      for (const c of ks) cat.set(c, (cat.get(c) ?? 0) + 1);
      for (const g of new Set(ks.map(groupOf))) if (g) group.set(g, (group.get(g) ?? 0) + 1);
    }
  }
  return { cat, group };
}

const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K` : String(n));
const winLabel = (w: Win) => WINS.find(([k]) => k === w)![1];
const viewsLabel = (a: number, b: number) => `${VIEW_OPTS.find(([k]) => k === `${a}-${b}`)?.[1] ?? short(a)} views`;
const langLabel = (l: Lang | "all") => LANG_OPTS.find(([k]) => k === l)![1];

function apply(d: Draft) {
  state.win = d.win;
  state.minV = d.minV;
  state.maxV = d.maxV;
  state.lang = d.lang;
  state.src = d.src;
  state.cats = d.cats;
  state.list = d.list;
  if (d.chans) setPick(d.chans);
  persist();
  renderFilterBar();
  resetFeed();
}

/** Channels picked in Home's channel row: one more filter on top of the others (none = all channels). */
function setPick(on: string[]) {
  chanPick.on = on;
  els.firstBtn.hidden = els.homeFirst.hidden = !resumable(state);
}
export function setChans(on: string[]) {
  setPick(on);
  renderFilterBar();
  resetFeed();
}
/** A channel (or Facebook page) of the library by its handle, in lower case. */
export const chanBy = (h: string) => [feed.ds, longNow()].flatMap((d) => d?.channels.find((c) => c.h.toLowerCase() === h) ?? [])[0];

// ---------- special days (the calendar is in days.ts, loaded on its own) ----------
export const dayHook: { chips?: () => HTMLElement[]; click?: (id: string) => void; open?: () => void } = {};
let dayLoad: Promise<unknown> | undefined;
export const loadDays = () => (dayLoad ??= import("./days").then(() => renderFilterBar()));
export function applyDays(days: string[], mode: "about" | "past") {
  if (days.join() === state.days.join() && mode === state.dayMode) return;
  state.days = days;
  state.dayMode = mode;
  persist();
  renderFilterBar();
  resetFeed();
}

/** Pick an ad type (Famous Brand Ads topic); "" = all. */
function applyAd(ad: string) {
  if (ad === state.ad) return;
  state.ad = ad;
  persist();
  renderFilterBar();
  resetFeed();
}

// ---------- source and channel size: always on, beside the order tabs (or behind one chip in a narrow Shorts player) ----------
const SIZE_NAME: Record<Size, string> = { s: "Small", m: "Medium", b: "Big" };

export function renderMix() {
  const fb = state.src === "fb";
  const all = state.size.length === 3;
  for (const b of els.mix.querySelectorAll<HTMLButtonElement>("button")) {
    const k = b.dataset.size;
    const on = b.dataset.src ? b.dataset.src === state.src : !fb && (k === "all" ? all : !all && state.size.includes(k as Size));
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
    if (b.dataset.size) b.setAttribute("aria-disabled", String(fb));
  }
  els.mixSize.classList.toggle("off", fb);
  const sizes = all ? "All sizes" : state.size.map((k) => SIZE_NAME[k]).join(" + ");
  const src = { all: "All", yt: "YouTube", fb: "Facebook" }[state.src];
  els.mixNote.textContent = fb
    ? "Channel size is for YouTube channels only."
    : state.src === "all" && !all
      ? `${sizes} YouTube channels. Facebook videos stay in.`
      : "";
  els.mixLabel.textContent = fb || all ? src : `${src} · ${sizes}`;
  els.mixChip.classList.toggle("on", state.src !== "all" || !all);
}

export function bindMix() {
  const close = () => {
    els.top.classList.remove("mix-open");
    els.mixChip.setAttribute("aria-expanded", "false");
  };
  els.mixChip.onclick = (e) => {
    e.stopPropagation();
    els.mixChip.setAttribute("aria-expanded", String(els.top.classList.toggle("mix-open")));
  };
  document.addEventListener("click", (e) => {
    if (!els.mix.contains(e.target as Node)) close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  els.mix.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    if (b.dataset.src) {
      if (b.dataset.src === state.src) return;
      state.src = b.dataset.src as Src;
    } else {
      // All, or one size at a time: from All a size shows just that size; more sizes add up; none (or all three) is All again
      const k = b.dataset.size as Size | "all";
      if (state.src === "fb") return;
      const every: Size[] = ["s", "m", "b"];
      const was = state.size.length === 3 ? [] : state.size;
      const next = k === "all" ? [] : every.filter((x) => (x === k ? !was.includes(k) : was.includes(x)));
      state.size = next.length && next.length < 3 ? next : every;
    }
    renderMix();
    apply({ ...state });
  });
  renderMix();
}

// ---------- top bar ----------
let countsKey = "";
let quickOrder: GroupId[] = [];

/** [⚙ Filters •n] + All · active time/language (✕) · what you picked · biggest main categories · More */
export function renderFilterBar() {
  const active =
    (state.win !== "all" ? 1 : 0) +
    (state.minV || state.maxV ? 1 : 0) +
    (state.lang !== "all" ? 1 : 0) +
    (state.cats.length ? 1 : 0) +
    (state.list ? 1 : 0) +
    (state.days.length ? 1 : 0) +
    (chanPick.on.length ? 1 : 0);
  els.filtBtn.querySelector(".filt-n")!.textContent = active ? String(active) : "";
  els.filtBtn.setAttribute("aria-label", active ? `Filters, ${active} on` : "Filters");
  els.filtBtn.classList.toggle("on", active > 0);

  // biggest main categories for this time range + language (order only changes with those, so chips don't jump)
  const key = `${feed.ds.generatedAt}|${state.win}|${state.minV}|${state.maxV}|${state.lang}|${state.src}|${state.size.join("")}|${state.days.join()}|${state.dayMode}|${state.list}|${refKey()}|${state.lists.map((l) => listSize(l)).join()}|${chanPick.on.join()}`;
  if (key !== countsKey) {
    countsKey = key;
    const n = counts(state).group;
    quickOrder = GROUPS.filter((g) => !isPersonalGroup(g.id) && (n.get(g.id) ?? 0) >= 8)
      .sort((a, b) => (n.get(b.id) ?? 0) - (n.get(a.id) ?? 0))
      .map((g) => g.id);
  }
  const chip = (label: string, data: Record<string, string>, on: boolean, aria?: string) => {
    const b = el("button", on ? "on" : "", label);
    b.type = "button";
    Object.assign(b.dataset, data);
    if (!data.clear && !data.more) b.setAttribute("aria-pressed", String(on));
    if (aria) b.setAttribute("aria-label", aria);
    return b;
  };
  // what's switched on comes first, so it's always in view on a phone; then the rest to pick from
  const out: HTMLElement[] = [];
  const rest: HTMLElement[] = [];
  // "All" clears the topics, so it's only there when some are picked
  // (not beside the ad types' own All: tapping the Brand ads chip takes it off)
  if (state.cats.length && !state.cats.includes("brandads")) rest.push(chip("All", { cat: "" }, false, "All categories"));
  // 📅 Days and the major days coming up (once the calendar has loaded); picked days count as switched on
  if (dayHook.chips) for (const b of dayHook.chips()) (b.classList.contains("on") ? out : rest).push(b);
  else void loadDays();
  // channels picked in Home's channel row (many: one chip for all of them)
  const only = chanPick.on;
  if (only.length > 3)
    out.push(chip(`${only.length} channels ✕`, { chan: "" }, true, `Only ${only.length} channels. Back to all channels`));
  else
    for (const h of only) {
      const n = chanBy(h)?.n ?? h;
      out.push(chip(`${n} ✕`, { chan: h }, true, `Only ${n}. Remove`));
    }
  // your channel lists (Competitors, Inspiration…): each is a feed of its own
  const curList = state.list ? listById(state.list) : undefined;
  if (curList) out.push(chip(`${listLabel(curList)} ✕`, { list: "" }, true, `${curList.name} feed. Back to all channels`));
  if (curList?.id === ANIMREF_ID) {
    out.push(
      chip(MODE_LABEL[refMode()], { ref: "1" }, refMode() !== 0, "Brand & marketing. Tap to also show business videos, then all videos"),
    );
    out.push(
      chip(
        REGIONS.find((r) => r.id === refRegion())!.label,
        { region: "1" },
        !!refRegion(),
        "Region. Tap to change: India, Bangladesh, Asia, Global",
      ),
    );
    out.push(
      chip(
        FORMATS.find((f) => f.id === refFormat())!.label,
        { format: "1" },
        !!refFormat(),
        "Format. Tap to change: animated, talking head, other (footage and graphics)",
      ),
    );
  }
  for (const l of state.lists) if (l !== curList && listSize(l)) rest.push(chip(listLabel(l), { list: l.id }, false, `${l.name} feed`));
  if (state.win !== "all") out.push(chip(`${winLabel(state.win)} ✕`, { clear: "win" }, true, `${winLabel(state.win)}. Remove`));
  if (state.minV || state.maxV)
    out.push(chip(`${viewsLabel(state.minV, state.maxV)} ✕`, { clear: "minV" }, true, `${viewsLabel(state.minV, state.maxV)}. Remove`));
  if (state.lang !== "all") out.push(chip(`${langLabel(state.lang)} ✕`, { clear: "lang" }, true, `${langLabel(state.lang)}. Remove`));
  // what you picked: a whole main category shows as one chip, single topics as their own chips
  const pickedGroups: GroupId[] = [];
  for (const g of GROUPS) {
    const st = groupState(state.cats, g.id);
    if (st === "all") {
      pickedGroups.push(g.id);
      out.push(chip(`${g.icon} ${g.label}`, { group: g.id }, true, g.label));
    } else if (st === "some")
      for (const c of groupCats(g.id).filter((x) => state.cats.includes(x)))
        out.push(chip(catInfo(c)!.short, { cat: c }, true, catInfo(c)!.label));
  }
  // ad types, in the Famous Brand Ads topic: on Home (and wide screens) a few chips + More…, in the Shorts player one chip
  if (state.cats.includes("brandads")) {
    const cur = state.ad;
    if (els.home.hidden && matchMedia("(max-width: 1199px)").matches)
      out.push(chip(`${cur ? adLabel(cur) : "Ad type: All"} ▾`, { ad: "?" }, !!cur, "Ad type. Tap to pick one"));
    else {
      out.push(el("span", "chip-sep", "Ad type"));
      out.push(chip("All", { ad: "" }, !cur, "All ad types"));
      for (const k of cur && !QUICK_ADS.includes(cur) ? [cur, ...QUICK_ADS] : QUICK_ADS) out.push(chip(adLabel(k), { ad: k }, cur === k));
      out.push(chip("More types…", { ad: "?" }, false, "More ad types"));
    }
  }
  out.push(...rest);
  const room = Math.max(
    0,
    QUICK - out.filter((x) => !x.dataset.ad && x.tagName === "BUTTON").length + (rest[0]?.dataset.cat === "" ? 1 : 0),
  );
  for (const g of quickOrder.filter((x) => groupState(state.cats, x) === "none").slice(0, room)) {
    const info = GROUPS.find((x) => x.id === g)!;
    out.push(chip(`${info.icon} ${info.label}`, { group: g }, false, info.label));
  }
  out.push(chip("More…", { more: "1" }, false, "More… all categories and topics"));
  els.chips.replaceChildren(...out);
}

export function bindFilterBar() {
  els.chips.setAttribute("role", "group");
  els.chips.setAttribute("aria-label", "Quick filters");
  els.filtBtn.onclick = () => openFilters();
  els.chips.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    if (b.dataset.more) return void openFilters(true);
    if (b.dataset.day !== undefined) return dayHook.click?.(b.dataset.day);
    if (b.dataset.ad !== undefined) {
      if (b.dataset.ad !== "?") return applyAd(b.dataset.ad === state.ad ? "" : b.dataset.ad);
      return void import("./adpick")
        .then((m) => m.pickAd({ title: "Ad type", current: state.ad, all: true }))
        .then((ad) => {
          if (ad !== null) applyAd(ad);
        });
    }
    if (b.dataset.ref) {
      setRefMode(nextMode(refMode()));
      return apply({ ...state });
    }
    if (b.dataset.format) {
      setRefFormat(nextFormat(refFormat()));
      return apply({ ...state });
    }
    if (b.dataset.region) {
      setRefRegion(nextRegion(refRegion()));
      return apply({ ...state });
    }
    if (b.dataset.chan !== undefined) return setChans(b.dataset.chan ? chanPick.on.filter((h) => h !== b.dataset.chan) : []);
    if (b.dataset.list !== undefined) return apply({ ...state, list: b.dataset.list });
    if (b.dataset.clear === "win") return apply({ ...state, win: "all" });
    if (b.dataset.clear === "minV") return apply({ ...state, minV: 0, maxV: 0 });
    if (b.dataset.clear === "lang") return apply({ ...state, lang: "all" });
    if (b.dataset.group) return apply({ ...state, cats: toggleGroup(state.cats, b.dataset.group as GroupId) });
    if (b.dataset.cat === undefined) return;
    const cat = b.dataset.cat as CatId | "";
    if (!cat && !state.cats.length) return;
    apply({ ...state, cats: cat ? toggleCat(state.cats, cat) : [] });
  });
}

// ---------- the Filters sheet ----------
export async function openFilters(toTopics = false) {
  const d: Draft = {
    win: state.win,
    minV: state.minV,
    maxV: state.maxV,
    lang: state.lang,
    src: state.src,
    cats: [...state.cats],
    list: state.list,
  };
  const box = el("div", "filt");
  let confirmBtn: HTMLButtonElement | null = null;

  /** A row that slides sideways: the chosen one in view, and a faded edge while there's more to the right. */
  const slideRow = (r: HTMLElement) => {
    const on = r.querySelector<HTMLElement>(".on");
    if (on && on.offsetLeft + on.offsetWidth > r.clientWidth) r.scrollLeft = on.offsetLeft - r.clientWidth / 2;
    const fade = () => r.classList.toggle("more", r.scrollLeft + r.clientWidth < r.scrollWidth - 2);
    r.onscroll = fade;
    fade();
  };
  const seg = <T extends string>(label: string, opts: [T, string][], get: () => T, set: (v: T) => void) => {
    const wrap = el("div", "filt-sec");
    wrap.append(el("div", "filt-head", label));
    const row = el("div", "filt-seg");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    for (const [v, text] of opts) {
      const b = el("button", "", text);
      b.type = "button";
      b.dataset.v = v;
      b.onclick = () => {
        set(v);
        update();
      };
      row.append(b);
    }
    wrap.append(row);
    return { wrap, row, get };
  };
  const time = seg(
    "Time",
    WINS,
    () => d.win,
    (v) => (d.win = v),
  );
  const views = seg(
    "Views",
    VIEW_OPTS,
    () => `${d.minV}-${d.maxV}`,
    (v) => {
      const [a, b] = v.split("-").map(Number);
      d.minV = a;
      d.maxV = b;
    },
  );
  const lang = seg(
    "Language",
    LANG_OPTS,
    () => d.lang,
    (v) => (d.lang = v),
  );

  // ---- channel lists
  const lists = el("div", "filt-sec");
  const listHead = el("div", "filt-head filt-head-row");
  const editLists = el("button", "filt-link", "Edit lists");
  editLists.type = "button";
  editLists.onclick = async () => {
    await manageLists((h) => feed.ds.channels.find((c) => c.h.toLowerCase() === h.toLowerCase())?.n ?? h);
    if (d.list && !listById(d.list)) d.list = "";
    renderListBtns();
    update();
  };
  listHead.append(el("span", "", "Channel lists"), editLists);
  const listRow = el("div", "filt-seg filt-lists");
  listRow.setAttribute("role", "group");
  listRow.setAttribute("aria-label", "Channel lists");
  lists.append(
    listHead,
    el("p", "filt-hint", "A feed of just the channels in a list. Add channels from a channel's page or the ⋯ menu."),
    listRow,
  );
  function renderListBtns() {
    listRow.replaceChildren();
    for (const l of [{ id: "", name: "All channels", icon: "", ch: [] as string[] }, ...state.lists]) {
      const b = el("button", "", l.id ? `${listLabel(l)} · ${listSize(l)}` : l.name);
      b.type = "button";
      b.dataset.v = l.id;
      b.onclick = () => {
        if (l.id && !listSize(l)) return void toast(`Nothing in ${l.name} yet — add channels from a channel's page or the ⋯ menu`);
        d.list = l.id;
        update();
      };
      listRow.append(b);
    }
  }
  renderListBtns();

  const topics = el("div", "filt-sec");
  const topHead = el("div", "filt-head filt-head-row");
  const clear = el("button", "filt-link", "Clear");
  clear.type = "button";
  clear.onclick = () => {
    d.cats = [];
    update();
  };
  topHead.append(el("span", "", "Categories"), clear);
  topics.append(
    topHead,
    el(
      "p",
      "filt-hint",
      "Tap a category for all its topics, or pick single topics. Islamic, Learn and Games & Chess are kept out of All — pick them to watch.",
    ),
  );
  const mainBtns = new Map<GroupId, HTMLButtonElement>();
  const topicBtns = new Map<CatId, HTMLButtonElement>();
  for (const g of GROUPS) {
    const card = el("div", "filt-card");
    const main = el("button", "filt-main");
    main.type = "button";
    main.append(el("span", "fm-ico", g.icon), el("span", "fm-name", g.label), el("span", "fm-n"), el("span", "fm-tick"));
    main.querySelector(".fm-ico")!.setAttribute("aria-hidden", "true");
    main.querySelector(".fm-tick")!.setAttribute("aria-hidden", "true");
    main.onclick = () => {
      d.cats = toggleGroup(d.cats, g.id);
      update();
    };
    mainBtns.set(g.id, main);
    card.append(main);
    const sub = groupCats(g.id);
    if (sub.length > 1) {
      const grid = el("div", "filt-grid");
      grid.setAttribute("role", "group");
      grid.setAttribute("aria-label", `${g.label} topics`);
      for (const id of sub) {
        const b = el("button", "filt-topic");
        b.type = "button";
        b.append(el("span", "ft-name", catInfo(id)!.label), el("span", "ft-n"));
        b.onclick = () => {
          d.cats = toggleCat(d.cats, id);
          update();
        };
        topicBtns.set(id, b);
        grid.append(b);
      }
      card.append(grid);
    }
    topics.append(card);
  }

  const reset = el("button", "filt-link", "Reset all");
  reset.type = "button";
  reset.onclick = () => {
    Object.assign(d, { win: "all", minV: 0, maxV: 0, lang: "all", cats: [], list: "", chans: [] });
    update();
  };
  box.append(reset, lists, time.wrap, views.wrap, lang.wrap, topics);

  function update() {
    listRow.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
      const on = b.dataset.v === d.list;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    for (const s of [time, views, lang])
      s.row.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
        const on = b.dataset.v === s.get();
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
      });
    const n = counts(d);
    for (const [g, b] of mainBtns) {
      const st = groupState(d.cats, g);
      const total = n.group.get(g) ?? 0;
      b.classList.toggle("on", st === "all");
      b.classList.toggle("some", st === "some");
      b.setAttribute("aria-pressed", st === "all" ? "true" : st === "some" ? "mixed" : "false");
      b.disabled = st === "none" && total === 0;
      b.querySelector(".fm-n")!.textContent = short(total);
      b.querySelector(".fm-tick")!.textContent = st === "all" ? "✓" : st === "some" ? "–" : "";
      b.setAttribute("aria-label", `${GROUPS.find((x) => x.id === g)!.label}, ${total} videos`);
    }
    for (const [id, b] of topicBtns) {
      const total = n.cat.get(id) ?? 0;
      const on = d.cats.includes(id);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
      b.disabled = !on && total === 0;
      b.querySelector(".ft-n")!.textContent = short(total);
      b.setAttribute("aria-label", `${catInfo(id)!.label}, ${total} videos`);
    }
    clear.hidden = !d.cats.length;
    const fs = { ...state, ...d };
    const total = feed.ds.videos.filter(feedFilter(feed.ds, fs, d.chans)).length;
    const lds = longNow();
    const longTotal = lds ? lds.videos.filter(feedFilter(lds, fs, d.chans)).length : 0;
    if (confirmBtn) {
      confirmBtn.textContent = total || longTotal ? `Show ${app.fmt(total + longTotal)} videos` : "Nothing matches";
      confirmBtn.title = longTotal ? `${app.fmt(total)} Shorts · ${app.fmt(longTotal)} long videos` : "";
      confirmBtn.disabled = !total && !longTotal;
    }
  }

  const ok = await confirmDialog({
    title: "Filters",
    extra: box,
    confirm: "Show",
    variant: "sheet",
    onOpen: (yes) => {
      confirmBtn = yes;
      update();
      for (const r of box.querySelectorAll<HTMLElement>(".filt-seg")) slideRow(r);
      if (toTopics) topics.scrollIntoView({ block: "start" });
    },
  });
  if (ok) apply(d);
}
