/**
 * Special days: a built-in calendar for the whole year (every Friday, fixed dates, rule-based days like Mother's Day,
 * moon-based days from a table), how important each is and how long ahead a creator should start preparing.
 * - the 📅 Days chip, and beside it the major days whose preparing time has started (at most 2)
 * - the Days sheet: Coming up (next 30 days, with "ready by" dates), the whole year month by month, search
 * - the filter: "About this day" (the title / caption says it) or "Last year's" (about it, posted in the weeks
 *   before the day in past years — what creators made for it)
 * - two calendars: 🌍 Global (everyone) and 🏷️ Brand (sale days, seasons, brand moments, by product type). In the
 *   Famous Brand Ads topic the sheet opens on Brand and the highlighted days come from it, for your product type.
 * Loaded on its own (not in the first download).
 */
import {
  byId,
  DAYS,
  type Day,
  dateLabel,
  daysTo,
  dayTest,
  hotDays,
  inCal,
  isHot,
  isAbout,
  isLast,
  nextOf,
  norm,
  PRODUCTS,
  readyBy,
  spans,
  today0,
  whenLabel,
} from "./calendar";
import { longNow } from "./data";
import { el } from "./dom";
import { app, feed } from "./feed";
import { applyDays, dayHook } from "./filters";
import { renderControls } from "./panels";
import { dayRule, feedFilter } from "./rank";
import { persist, state } from "./store";
import type { Dataset } from "./types";
import { confirmDialog } from "./ui";

dayRule.test = (ids, past) => dayTest(ids, past);

/** Watching brand ads (the Famous Brand Ads topic): the brand calendar for your product type; otherwise undefined = global. */
const brandProd = () => (state.cats.includes("brandads") ? state.dayProd : undefined);

// ---------- the chips beside the filters ----------
dayHook.chips = () => {
  const t0 = today0();
  const b = (label: string, day: string, on: boolean, aria: string, cls = "") => {
    const x = el("button", `${on ? "on" : ""} ${cls}`.trim(), label);
    x.type = "button";
    x.dataset.day = day;
    if (day) x.setAttribute("aria-pressed", String(on));
    x.setAttribute("aria-label", aria);
    return x;
  };
  const out = [b("📅 Days", "", false, "Special days: see the calendar and filter by a day")];
  const picked = state.days.map(byId).filter((d): d is Day => !!d);
  if (picked.length)
    for (const d of picked)
      out.push(b(`${d.e} ${d.en}${state.dayMode === "past" && !d.weekly ? " · last year's" : ""} ✕`, d.id, true, `${d.en}. Remove`));
  else
    for (const { d, sp } of hotDays(t0, brandProd()).slice(0, 2)) {
      const w = `${d.en} · ${whenLabel(sp, t0).replace("in ", "")}`;
      out.push(b(`${d.e} ${w}`, d.id, false, `${w}: time to prepare. Show videos about it`, "dy-hot"));
    }
  return out;
};
dayHook.click = (id) => {
  if (!id) return void openDays();
  if (state.days.includes(id)) {
    const rest = state.days.filter((x) => x !== id);
    applyDays(rest, rest.length ? state.dayMode : "about"); // the last one gone: next time starts with About this day
  } else applyDays([id], "about");
};
dayHook.open = () => void openDays();

// ---------- the Days sheet ----------
function sets(): Dataset[] {
  return [feed.ds, longNow()].filter((x): x is Dataset => !!x);
}
/** Videos about each day, with your other filters. */
function countAll(past: boolean) {
  const t0 = today0();
  const n = new Map<string, number>();
  for (const ds of sets()) {
    const pass = feedFilter(ds, { ...state, days: [] });
    for (const s of ds.videos) {
      if (!pass(s)) continue;
      for (const d of DAYS) if (past ? isLast(d, s, t0) : isAbout(d, s)) n.set(d.id, (n.get(d.id) ?? 0) + 1);
    }
  }
  return n;
}

async function openDays() {
  const t0 = today0();
  const pick = new Set(state.days.filter((id) => byId(id)));
  let past = state.dayMode === "past";
  let minor = false;
  let q = "";
  const counts = { about: countAll(false), past: undefined as Map<string, number> | undefined };
  const cnt = () => {
    if (past && !counts.past) counts.past = countAll(true);
    return (past ? counts.past : counts.about) as Map<string, number>;
  };
  let confirmBtn: HTMLButtonElement | null = null;
  let brand = brandProd() !== undefined; // which calendar: in brand ads, the brand one
  const prod = () => (brand ? state.dayProd : undefined);

  const box = el("div", "filt dy");
  const tabs = el("div", "filt-seg dy-seg");
  tabs.setAttribute("aria-label", "Calendar");
  const tabBtns = (
    [
      [false, "🌍 Global"],
      [true, "🏷️ Brand"],
    ] as const
  ).map(([k, label]) => {
    const x = el("button", "", label);
    x.type = "button";
    x.onclick = () => {
      brand = k;
      update();
    };
    tabs.append(x);
    return [k, x] as const;
  });
  // the brand calendar's product types
  const prods = el("div", "dy-prods");
  prods.setAttribute("aria-label", "Your product type");
  const prodBtns = [["", "All products"] as [string, string], ...PRODUCTS].map(([k, label]) => {
    const x = el("button", "", label);
    x.type = "button";
    x.onclick = () => {
      state.dayProd = k;
      persist();
      update();
    };
    prods.append(x);
    return [k, x] as const;
  });
  const search = el("input", "dy-q");
  search.type = "search";
  search.placeholder = "Search a day: eid, বিজয়, black friday…";
  search.setAttribute("aria-label", "Search special days");
  search.dataset.ownEnter = "1"; // Enter in the search box does not close the sheet
  search.oninput = () => {
    q = norm(search.value.trim());
    update();
  };

  const seg = el("div", "filt-seg dy-seg");
  seg.setAttribute("aria-label", "Match videos");
  const segBtns = (
    [
      ["about", "About this day"],
      ["past", "Last year's"],
    ] as const
  ).map(([k, label]) => {
    const x = el("button", "", label);
    x.type = "button";
    x.onclick = () => {
      past = k === "past";
      update();
    };
    seg.append(x);
    return [k, x] as const;
  });
  const segHint = el("p", "filt-hint");

  // one button per day, kept in a list so update() can mark them
  const rows: {
    d: Day;
    b: HTMLButtonElement;
    n: HTMLElement;
    wrap: HTMLElement;
    card?: { sp: [number, number]; sub: HTMLElement; text: string; late: boolean };
  }[] = [];
  const dayBtn = (d: Day, label: string, sub: string, cls: string, wrap?: HTMLElement) => {
    const x = el("button", cls);
    x.type = "button";
    x.dataset.id = d.id;
    const n = el("span", "dy-n");
    x.append(el("span", "dy-name", label), n);
    if (sub) x.append(el("span", "dy-sub", sub));
    x.onclick = () => {
      if (pick.has(d.id)) pick.delete(d.id);
      else pick.add(d.id);
      update();
    };
    rows.push({ d, b: x, n, wrap: wrap ?? x });
    return x;
  };

  // Coming up: the next 30 days
  const up = el("div", "filt-sec");
  up.append(el("div", "filt-head", "Coming up"));
  const soon = DAYS.flatMap((d) => {
    const sp = nextOf(d, t0);
    return sp && daysTo(sp[0], t0) <= 30 ? [{ d, sp }] : [];
  }).sort((a, b) => a.sp[0] - b.sp[0]);
  for (const { d, sp } of soon) {
    const card = el("div", "dy-card");
    const rb = readyBy(d, sp);
    const late = rb < t0 && daysTo(sp[0], t0) > 0;
    const left = daysTo(sp[0], t0);
    const sub =
      left > 0
        ? `${whenLabel(sp, t0)} · ready by ${dateLabel(rb)}${late ? " · late" : ""}`
        : left === 0 && sp[1] === sp[0]
          ? "today"
          : `on now · until ${dateLabel(sp[1])}`;
    const dates = sp[1] > sp[0] ? `${dateLabel(sp[0])} to ${dateLabel(sp[1])}` : dateLabel(sp[0]);
    card.append(dayBtn(d, `${d.e} ${d.en} · ${dates}${d.moon ? " ~" : ""}`, sub, "dy-pick", card));
    const r = rows[rows.length - 1];
    r.card = { sp, sub: r.b.querySelector(".dy-sub")!, text: sub, late };
    if (!d.weekly) {
      const last = el("button", "dy-last", "See last year's");
      last.type = "button";
      last.dataset.last = d.id;
      last.setAttribute("aria-label", `See last year's ${d.en} videos, most viewed first`);
      last.onclick = () => {
        pick.clear();
        pick.add(d.id);
        past = true;
        update();
        if (confirmBtn?.disabled) return;
        state.tab = "top"; // most viewed first
        state.rev = false;
        renderControls();
        confirmBtn?.click();
      };
      card.append(last);
    }
    up.append(card);
  }

  // The whole year, month by month from this one
  const year = el("div", "filt-sec");
  year.append(el("div", "filt-head", "Whole year"));
  const months: { det: HTMLDetailsElement; mine: typeof rows }[] = [];
  const now = new Date(t0);
  for (let i = 0; i < 12; i++) {
    const y = now.getFullYear() + Math.floor((now.getMonth() + i) / 12);
    const m = (now.getMonth() + i) % 12;
    const inMonth = DAYS.flatMap((d) =>
      spans(d, y)
        .filter((sp) => new Date(sp[0]).getMonth() === m)
        .map((sp) => ({ d, sp })),
    ).sort((a, b) => a.sp[0] - b.sp[0]);
    const det = el("details", "dy-mo");
    det.open = i === 0;
    const sum = el(
      "summary",
      "",
      `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m]} ${y}`,
    );
    det.append(sum);
    const first = rows.length;
    for (const { d, sp } of inMonth) {
      const gone = sp[1] < t0;
      const to = sp[1] > sp[0] ? ` to ${dateLabel(sp[1])}` : "";
      det.append(
        dayBtn(d, `${new Date(sp[0]).getDate()}${to} · ${d.e} ${d.en}${d.moon ? " ~" : ""}${gone ? " (passed)" : ""}`, "", "dy-row"),
      );
    }
    months.push({ det, mine: rows.slice(first) });
    year.append(det);
  }
  const fri = DAYS.find((d) => d.weekly)!;
  const weekly = el("details", "dy-mo");
  weekly.append(el("summary", "", "Every week"), dayBtn(fri, `${fri.e} ${fri.en}`, "", "dy-row"));
  months.push({ det: weekly, mine: rows.slice(-1) });
  year.append(weekly);

  const minorLbl = el("label", "dy-minor");
  const minorBox = el("input");
  minorBox.type = "checkbox";
  minorBox.onchange = () => {
    minor = minorBox.checked;
    update();
  };
  minorLbl.append(minorBox, " Show smaller days too");
  const note = el("p", "filt-hint", "~ = moon-based date, an estimate: it can move by a day. Highlighted = time to prepare.");

  box.append(tabs, prods, search, seg, segHint, up, year, minorLbl, note);

  function update() {
    const pr = prod();
    for (const [k, x] of tabBtns) {
      x.classList.toggle("on", k === brand);
      x.setAttribute("aria-pressed", String(k === brand));
    }
    prods.hidden = !brand;
    for (const [k, x] of prodBtns) {
      x.classList.toggle("on", k === state.dayProd);
      x.setAttribute("aria-pressed", String(k === state.dayProd));
    }
    for (const [k, x] of segBtns) {
      x.classList.toggle("on", (k === "past") === past);
      x.setAttribute("aria-pressed", String((k === "past") === past));
    }
    segHint.textContent = past
      ? "Videos about the day, posted in the 5 weeks before it in past years: what creators made for it."
      : "Videos whose title or caption is about the day.";
    const n = cnt();
    for (const r of rows) {
      const on = pick.has(r.d.id);
      const c = n.get(r.d.id) ?? 0;
      r.b.setAttribute("aria-pressed", String(on));
      r.b.disabled = !on && c === 0;
      r.n.textContent = app.fmt(c);
      const name = `${r.d.en} ${r.d.bn} ${r.d.id}`.toLowerCase();
      r.wrap.hidden = !inCal(r.d, pr) || (q ? !name.includes(q) : r.d.imp === 3 && !minor && !on);
      if (r.card) {
        const hot = isHot(r.d, r.card.sp, t0, pr);
        r.wrap.classList.toggle("hot", hot);
        r.card.sub.textContent = r.card.text + (hot && !r.card.late && daysTo(r.card.sp[0], t0) > 0 ? " · prepare now" : "");
      }
    }
    for (const { det, mine } of months) {
      det.hidden = mine.every((r) => r.wrap.hidden);
      if (q && !det.hidden) det.open = true;
    }
    up.hidden = rows.every((r) => !up.contains(r.wrap) || r.wrap.hidden);
    if (confirmBtn) {
      if (!pick.size) {
        confirmBtn.textContent = state.days.length ? "Show all videos" : "Done";
        confirmBtn.disabled = false;
        return;
      }
      const f = { ...state, days: [...pick], dayMode: past ? ("past" as const) : ("about" as const) };
      let total = 0;
      for (const ds of sets()) total += ds.videos.filter(feedFilter(ds, f)).length;
      confirmBtn.textContent = total ? `Show ${app.fmt(total)} videos` : "Nothing matches";
      confirmBtn.disabled = !total;
    }
  }

  const ok = await confirmDialog({
    title: "📅 Special days",
    extra: box,
    confirm: "Show",
    variant: "sheet",
    onOpen: (yes) => {
      confirmBtn = yes;
      update();
    },
  });
  if (ok) applyDays([...pick], past ? "past" : "about");
}
