/**
 * The side panel: shows the reels collected from the Facebook tab you're on, lets you filter, sort,
 * search and pick, then opens Freed with the picked ones ("#add=id,id,…"), where you choose
 * categories and lists and add them.
 */
// Freed lives at both addresses while it moves to its own domain: the panel finds an open tab at either.
// APP is the one it opens and asks for lookups; when the new domain is live, put it first.
const APPS = ["https://freed.ecomgy.com/", "https://reel-feed.ecomgy.com/", "https://reel-feed.robiulhr2201.workers.dev/"];
const APP = APPS[0];
const MAX_SEND = 60; // the app adds up to 60 at a time
const PAGE_ROWS = 400; // reels drawn in the list at once (the rest are one tap away); picking and filtering use them all
let rows = PAGE_ROWS;

const $ = (id) => document.getElementById(id);
let tabId = null;
let data = null; // the content script's snapshot
const picked = new Set();
let info = {}; // id -> { t: title, d: rest of the caption } (kept on this computer)
let fetching = false;

let added = new Set(); // numbers of the reels you've already added in Freed (the app sends them)
let thisReel = ""; // the reel number when this tab is a single reel on Facebook
let libraryAt = 0; // when the app last sent that list (ms); 0 = never
let gridFix = []; // the added reels on this page, with the play counts the grid shows
let flagged = []; // added reels whose saved views look too low (the app sends them): { id, t, v, l }
let saved = {}; // id -> the views Freed has saved for each added reel (the app sends them)

function setLibrary(lib) {
  added = new Set(Array.isArray(lib?.ids) ? lib.ids : []);
  libraryAt = lib?.at || 0;
  flagged = Array.isArray(lib?.flagged) ? lib.flagged : [];
  saved = lib?.views && typeof lib.views === "object" ? lib.views : {};
  drawGrid();
  for (const id of added) picked.delete(id); // can't add what you already have
  drawThisReel();
  drawCheck();
}
let link = "unknown"; // Freed: unknown | checking | ok (it answers) | closed (no tab) | silent (open, no answer)
let appTabIds = [];
let connecting = false;

/** Gets in touch with Freed: puts the bridge script into every open Freed tab (Chrome only adds
 *  it to tabs opened after the extension was installed or reloaded) and waits for the app's answer. */
async function connect() {
  if (connecting) return;
  connecting = true;
  link = "checking";
  draw();
  const before = libraryAt;
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: APPS.map((a) => `${a}*`) });
  } catch {}
  appTabIds = tabs.map((t) => t.id);
  for (const t of tabs) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["bridge.js"] });
    } catch {}
  }
  if (tabs.length) await new Promise((r) => setTimeout(r, 1500));
  link = !tabs.length ? "closed" : libraryAt > before ? "ok" : "silent";
  connecting = false;
  draw();
}

chrome.storage.local.get(["info", "library"]).then((s) => {
  info = s.info || {};
  setLibrary(s.library);
  draw();
  void connect();
});
// The app (open in any tab) sends the list again whenever it changes: marks update at once.
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !ch.library) return;
  setLibrary(ch.library.newValue);
  link = "ok"; // it just answered
  draw();
});

function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}
/** Watch a reel here, at the top of the panel: Facebook's player, shown through a small page on Reel
 *  Feed's own site (Facebook's player doesn't take to sitting directly in an extension page). */
let watching = null;
function watch(id) {
  watching = id;
  const box = $("player");
  box.hidden = !id;
  box.replaceChildren();
  if (id) {
    const f = document.createElement("iframe");
    f.src = `${APP}embed/fb?id=${encodeURIComponent(id)}`; // (the site answers /embed/fb.html with a redirect to this)
    f.title = "Facebook reel";
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; // (the allow list already covers fullscreen: Chrome warns if allowFullscreen is set too)
    const row = document.createElement("div");
    row.className = "row";
    const win = document.createElement("button");
    win.type = "button";
    win.textContent = "↗ Open in a window";
    win.title = "If it doesn't play here, watch it in a window of its own";
    win.onclick = () => void openWindow(id);
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "✕ Close";
    close.onclick = () => watch(null);
    row.append(win, close);
    box.append(f, row);
    box.scrollIntoView({ block: "nearest" });
  }
  draw();
}

/** The same reel on Facebook, in a small window next to the panel (the next one reuses it). */
let watchWin = null;
async function openWindow(id) {
  const url = `https://www.facebook.com/reel/${id}/`;
  try {
    if (watchWin != null) {
      const w = await chrome.windows.get(watchWin, { populate: true });
      await chrome.tabs.update(w.tabs[0].id, { url });
      await chrome.windows.update(watchWin, { focused: true });
      return;
    }
  } catch {
    watchWin = null; // you closed it: open a new one
  }
  try {
    const w = await chrome.windows.create({ url, type: "popup", width: 460, height: 820 });
    watchWin = w.id;
  } catch {
    window.open(url, "_blank"); // a plain new tab if a window can't be made
  }
}

const textOf = (id) => (info[id] ? `${info[id].t} ${info[id].d}` : "");

function parseNum(text) {
  const m = /^\s*([\d.]+)\s*([KMB])?\s*$/i.exec(text || "");
  if (!m) return 0;
  return Math.round(Number(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[(m[2] || "").toUpperCase()] || 1));
}

function compact(n) {
  if (n >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${+(n / 1e3).toFixed(1)}K`;
  return String(n);
}

/** The reels after search, min views and sort. */
function shown() {
  if (!data) return [];
  const q = $("search").value.trim().toLowerCase();
  const min = parseNum($("minViews").value);
  const show = $("show").value;
  const list = data.reels.filter(
    (r) =>
      r.views >= min &&
      (show === "all" || (show === "added") === added.has(r.id)) &&
      (!q || r.id.includes(q) || textOf(r.id).toLowerCase().includes(q)),
  );
  const sort = $("sort").value;
  if (sort === "most") list.sort((a, b) => b.views - a.views);
  else if (sort === "least") list.sort((a, b) => a.views - b.views);
  else list.sort((a, b) => a.pos - b.pos);
  return list;
}

let guideFolded = false; // folded once by itself (after that it stays as you left it)

function draw() {
  const ul = $("list");
  const page = data?.page;
  $("pageName").textContent = page?.name || "Freed collector";
  $("scrollBtn").disabled = !data;
  $("scrollBtn").textContent = data?.running ? "Stop scrolling" : "Keep scrolling";
  // The guard on the auto-scroll: what it has counted today, and why it may be asking for a break
  const g = data?.guard;
  const wait = g ? g.cooldownUntil - Date.now() : 0;
  $("scrollBtn").disabled = !data || (!data.running && (g?.note?.level === "stop" && (wait > 0 || /today/.test(g.note.text))));
  const gn = $("guardNote");
  gn.hidden = !g?.note;
  gn.className = `note guard-${g?.note?.level ?? "warn"}`;
  gn.textContent = g?.note ? `${g.note.level === "stop" ? "⏸" : "⚠️"} ${g.note.text}` : "";
  const gm = $("guardMeter");
  gm.hidden = !g;
  if (g) gm.textContent = `Auto-scroll today: ${g.reels.toLocaleString()} of ${g.limits.dayReels.toLocaleString()} reels · ${Math.floor(g.ms / 60000)} of ${Math.round(g.limits.dayMs / 60000)} min`;
  // With nothing to list the guide is open and the rest is hidden; once reels appear it folds away
  // (open it again any time with "How to use this").
  const empty = !data || !data.reels.length;
  document.body.classList.toggle("empty", empty);
  if (empty) $("guide").open = true;
  else if (!guideFolded) {
    $("guide").open = false;
    guideFolded = true;
  }
  if (!data) {
    ul.replaceChildren();
    $("counts").textContent = "";
    updateSend();
    return;
  }
  const n = data.reels.length;
  const nAdded = data.reels.filter((r) => added.has(r.id)).length;
  drawGrid(); // the reels you already added are in this grid with their real play counts
  const linked = libraryAt > 0;
  $("status").textContent = data.running
    ? `Scrolling slowly… ${n} reels so far${linked ? ` · ${nAdded} already added` : ""}`
    : n
      ? `${n} reels found${n >= data.cap ? ` (the most it collects: ${data.cap})` : ""}${linked ? ` · ${nAdded} already added · ${n - nAdded} not added yet` : ""}. Scroll the page (or "Keep scrolling") to find more.`
      : "No reels found yet. Scroll the page a little (or click Keep scrolling).";
  // Where the "already added" marks come from, and what to do when they can't
  const since = linked ? ` (updated ${ago(libraryAt)})` : "";
  const note = {
    checking: "Checking Freed…",
    ok: `✓ Freed says you've added ${added.size} video${added.size === 1 ? "" : "s"}${since}.`,
    closed: linked
      ? `Freed isn't open in a tab, so these marks may be out of date${since}.`
      : "Freed isn't open in a tab, so I can't see what you've added yet. Open it:",
    silent: "Freed is open but didn't answer (it may be an older version). Reload that tab:",
  };
  $("syncNote").textContent = note[link] ?? "Looking for Freed…";
  const action = { ok: "↻ Refresh", closed: "Open Freed", silent: "Reload Freed tab" }[link];
  $("openApp").hidden = !action;
  if (action) $("openApp").textContent = action;
  $("openApp").disabled = connecting; // (a check is already running)
  // What the panel sees, in plain text, to read out when the marks don't match what you expect
  const sample = (ids) => [...ids].slice(0, 3).join(", ") || "none";
  $("diagText").textContent = [
    `Extension version: ${chrome.runtime.getManifest().version}`,
    `Freed tabs found: ${appTabIds.length}   (check: ${link})`,
    `Last list from Freed: ${libraryAt ? ago(libraryAt) : "never"}   · videos it reports: ${added.size}`,
    `Freed's ids (first 3): ${sample(added)}`,
    `Reels on this page: ${n}   · marked as added: ${nAdded}`,
    `This page's ids (first 3): ${sample(data.reels.map((r) => r.id))}`,
  ].join("\n");
  const list = shown();
  const visible = list.slice(0, rows);
  void fillInfo(visible); // titles are looked up for the rows on screen only
  const counts = () => `${list.length} shown · ${picked.size} selected`;
  $("counts").textContent = counts();
  const items = visible.map((r) => {
    const isAdded = added.has(r.id);
    const li = document.createElement("li");
    li.className = isAdded ? "added" : picked.has(r.id) ? "on" : "";
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = !isAdded && picked.has(r.id);
    box.disabled = isAdded; // already in Freed
    box.onchange = () => {
      if (box.checked) picked.add(r.id);
      else picked.delete(r.id);
      li.className = box.checked ? "on" : "";
      $("counts").textContent = counts();
      updateSend();
    };
    const img = document.createElement("img");
    img.alt = "";
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    if (r.thumb) img.src = r.thumb;
    const box2 = document.createElement("div");
    box2.className = "info";
    const views = document.createElement("div");
    views.className = "views";
    views.textContent = r.views ? `${compact(r.views)} views` : r.viewsText || "views unknown";
    const known = info[r.id];
    const title = document.createElement("div");
    title.className = "title";
    title.textContent = known?.t || (known || failed.has(r.id) ? `Reel ${r.id}` : "Getting its title…");
    box2.append(title);
    if (known?.d) {
      const desc = document.createElement("div");
      desc.className = "cap";
      desc.textContent = known.d;
      box2.append(desc);
    }
    box2.append(views);
    if (isAdded) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = "✓ Added";
      views.append(" ", badge);
    }
    box.setAttribute("aria-label", `${isAdded ? "Already added: " : "Select "}${known?.t || `reel ${r.id}`}, ${views.textContent}`);
    label.append(box, img, box2);
    const play = document.createElement("button");
    play.type = "button";
    play.className = "watch";
    play.textContent = watching === r.id ? "■" : "▶";
    play.title = watching === r.id ? "Close the player" : "Watch it here";
    play.setAttribute("aria-label", `${watching === r.id ? "Stop" : "Watch"} ${known?.t || `reel ${r.id}`}`);
    play.onclick = () => watch(watching === r.id ? null : r.id);
    li.append(label, play);
    return li;
  });
  if (list.length > visible.length) {
    const li = document.createElement("li");
    li.className = "more";
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `Show ${Math.min(PAGE_ROWS, list.length - visible.length)} more (${list.length - visible.length} not drawn)`;
    b.onclick = () => {
      rows += PAGE_ROWS;
      draw();
    };
    li.append(b);
    items.push(li);
  }
  ul.replaceChildren(...items);
  updateSend();
}

function updateSend() {
  const n = picked.size;
  const btn = $("sendBtn");
  btn.disabled = !n || n > MAX_SEND;
  btn.textContent = n ? `Add ${n} to Freed` : "Add to Freed";
  $("footNote").textContent =
    n > MAX_SEND
      ? `Freed adds up to ${MAX_SEND} at a time — unselect ${n - MAX_SEND}.`
      : n
        ? "Freed opens; pick categories and lists there, then Add."
        : "";
}

async function ask(msg) {
  if (tabId == null) return null;
  try {
    return await chrome.tabs.sendMessage(tabId, msg);
  } catch {
    return null; // not a Facebook tab, or opened before the extension was installed
  }
}

/** Where the current tab is: a page's Reels tab, some other Facebook page, or not Facebook. */
function placeOf(url) {
  let u;
  try {
    u = new URL(url || "");
  } catch {
    return "other";
  }
  if (!/^(www|web)\.facebook\.com$/.test(u.hostname) || u.protocol !== "https:") return "other";
  return /\/reels\/?$/.test(u.pathname) || u.searchParams.get("sk") === "reels_tab" ? "reels" : "facebook";
}

const WHERE = {
  other: "This tab isn't Facebook. Open a Facebook page, then click its Reels tab.",
  facebook: "You're on Facebook, but not on a page's Reels tab. Open the page and click its “Reels” tab. (A single reel you're watching can be added below.)",
  reels: "Couldn't read this tab. Reload it once, then open this panel again.",
};

/** The number of the reel you're watching on Facebook (a /reel/<number> address), or "". Read from the address only. */
function reelIdOf(url) {
  try {
    const u = new URL(url || "");
    if (u.protocol !== "https:" || !/^(www|web)\.facebook\.com$/.test(u.hostname)) return "";
    return /^\/reel\/(\d{5,25})\/?$/.exec(u.pathname)?.[1] ?? "";
  } catch {
    return "";
  }
}

function drawThisReel() {
  const box = $("thisReel");
  box.hidden = !thisReel;
  if (!thisReel) {
    $("thisViews").hidden = true;
    return;
  }
  const isAdded = added.has(thisReel);
  $("thisReelText").textContent = isAdded ? "You're watching a reel that is already in Freed." : "You're watching a reel.";
  $("thisReelBtn").disabled = isAdded;
  $("thisReelBtn").textContent = isAdded ? "Already added" : "Add this reel to Freed";
  // an added reel: fix its saved views (only ever raised)
  const row = $("thisViews");
  row.hidden = !isAdded;
  if (!isAdded) return;
  const bad = flagged.find((f) => f.id === thisReel);
  $("thisViewsText").textContent = bad
    ? `Saved: ${compact(bad.v)} views · ${compact(bad.l)} reactions — the views look too low.`
    : "Saved views not right? Enter what Facebook shows.";
  if (readFor !== thisReel) void readViewsFromPage(thisReel);
}

/** "1.2M", "850K", "1,234" → a whole number (0 when it isn't one). */
function parseCount(text) {
  return parseNum(String(text || "").replace(/[,\s]/g, ""));
}

/** Every added reel on this page: what Freed has saved, what the grid shows, and what would happen. */
function viewsPlan() {
  const order = { raise: 0, same: 1, lower: 2, none: 3 };
  return (data?.reels || [])
    .filter((r) => added.has(r.id))
    .map((r) => {
      const was = Object.hasOwn(saved, r.id) ? saved[r.id] : null; // null = Freed didn't say
      const now = r.views > 0 ? Math.round(r.views) : 0;
      const kind = !now ? "none" : was === null || now > was ? "raise" : now < was ? "lower" : "same";
      return { id: r.id, was, now, kind, thumb: r.thumb };
    })
    .sort((a, b) => order[a.kind] - order[b.kind] || b.now - (b.was || 0) - (a.now - (a.was || 0)));
}
const KIND_TEXT = {
  raise: "↑ Will be raised",
  same: "Same as saved",
  lower: "Kept: Freed has more",
  none: "No number on the page",
};
function drawGrid() {
  const plan = viewsPlan();
  gridFix = plan.filter((p) => p.kind === "raise").slice(0, 150);
  $("gridViews").hidden = !plan.length;
  if (!plan.length) return;
  const n = (k) => plan.filter((p) => p.kind === k).length;
  $("gridSummary").textContent = `Views of the ${plan.length} added reel${plan.length === 1 ? "" : "s"} on this page · ${n("raise")} to raise`;
  $("gridViewsNote").textContent = `${n("raise")} to raise · ${n("same")} same · ${n("lower")} kept (Freed has more) · ${n("none")} with no number on the page`;
  const all = $("gridViewsBtn");
  all.hidden = !gridFix.length;
  all.textContent = `Update all ${gridFix.length} in Freed…`;
  $("gridList").replaceChildren(
    ...plan.map((p) => {
      const li = document.createElement("li");
      li.className = `kind-${p.kind}`;
      const img = document.createElement("img");
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      if (p.thumb) img.src = p.thumb;
      const box = document.createElement("div");
      box.className = "g-info";
      const title = document.createElement("div");
      title.className = "g-title";
      title.textContent = info[p.id]?.t || `Reel ${p.id}`;
      const nums = document.createElement("div");
      nums.className = "g-nums";
      nums.textContent = `Saved ${p.was === null ? "unknown" : compact(p.was)} → page shows ${p.now ? compact(p.now) : "nothing"}`;
      const kind = document.createElement("span");
      kind.className = "g-kind";
      kind.textContent = KIND_TEXT[p.kind];
      box.append(title, nums, kind);
      li.append(img, box);
      if (p.kind === "raise") {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = "Update";
        b.setAttribute("aria-label", `Update ${info[p.id]?.t || `reel ${p.id}`} to ${compact(p.now)} in Freed`);
        b.onclick = () => chrome.tabs.create({ url: `${APP}added#views=${p.id}:${p.now}` }); // Freed shows what changes, then you confirm
        li.append(b);
      }
      return li;
    }),
  );
}
$("gridViewsBtn").onclick = () => {
  if (!gridFix.length) return;
  const list = gridFix.map((r) => `${r.id}:${r.now}`).join(",");
  chrome.tabs.create({ url: `${APP}added#views=${list}` }); // Freed raises the saved numbers (never lowers them) and offers one Undo
};

/** The "… views" / "… plays" number shown on the reel's own page (0 if it can't be read). Reads, never writes. */
async function viewsOnPage() {
  try {
    if (tabId == null) return 0;
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const m = /([\d.,]+\s?[KMB]?)\s*(?:views|plays)\b/i.exec(document.body?.innerText || "");
        return m ? m[1] : "";
      },
    });
    return parseCount(res?.result);
  } catch {
    return 0; // the page can't be read
  }
}

/** What this tab knows that Freed's own lookup often can't get (Facebook shows its server a bare page):
 *  the views on each reel and, on a page's Reels tab, whose page it is. Added to the "#add=" hand-over. */
function handOver(ids, views, page) {
  const v = ids.filter((id) => views[id] > 0).map((id) => `${id}:${views[id]}`);
  let h = `#add=${ids.join(",")}`;
  if (v.length) h += `&v=${v.join(",")}`;
  if (page?.name) h += `&pn=${encodeURIComponent(page.name)}&pu=${encodeURIComponent(page.url || "")}`;
  return `${APP}added${h}`;
}

let readFor = ""; // the reel whose page was already read for a views number
/** Looks once at the reel's own page for "… views" / "… plays" and puts it in the box (you can change it). Reads, never writes. */
async function readViewsFromPage(id) {
  readFor = id;
  const input = $("thisViewsInput");
  input.value = "";
  const n = await viewsOnPage();
  if (n > 0 && thisReel === id && !input.value) input.value = compact(n);
}
$("thisViewsBtn").onclick = () => {
  const n = parseCount($("thisViewsInput").value);
  if (!thisReel || !added.has(thisReel)) return;
  if (!(n > 0 && n <= 5e9)) {
    $("thisViewsText").textContent = "Type the real number of views first, for example 1.2M or 850K.";
    return;
  }
  chrome.tabs.create({ url: `${APP}added#views=${thisReel}:${n}` }); // Freed raises the saved number (never lowers it) and offers Undo
};

/** The reels whose saved views look too low: open one, check it, update it. */
function drawCheck() {
  const box = $("checkViews");
  box.hidden = !flagged.length;
  if (!flagged.length) return;
  $("checkSummary").textContent = `Check views (${flagged.length})`;
  $("checkList").replaceChildren(
    ...flagged.map((f) => {
      const li = document.createElement("li");
      const t = document.createElement("span");
      t.className = "check-t";
      t.textContent = f.t || `reel ${f.id}`;
      const m = document.createElement("span");
      m.className = "note";
      m.textContent = `Saved ${compact(f.v)} views · ${compact(f.l)} reactions`;
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = "Open";
      open.setAttribute("aria-label", `Open ${f.t || f.id} on Facebook`);
      open.onclick = () => chrome.tabs.create({ url: `https://www.facebook.com/reel/${f.id}/` });
      li.append(t, m, open);
      return li;
    }),
  );
}
$("thisReelBtn").onclick = async () => {
  if (!thisReel || added.has(thisReel)) return;
  const id = thisReel;
  const n = await viewsOnPage(); // the views Facebook shows you here (its lookup for Freed often gets none)
  chrome.tabs.create({ url: handOver([id], { [id]: n }) }); // the same hand-over as the list: you choose the category there
};

async function refresh() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const changed = tab?.id !== tabId;
  tabId = tab?.id ?? null;
  const place = placeOf(tab?.url);
  thisReel = reelIdOf(tab?.url);
  drawThisReel();
  let snap = null;
  if (place === "reels") {
    // The collector is put into the tab only now, and only on a Reels tab — never on other pages.
    snap = await ask({ t: "get" });
    if (!snap) {
      try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
        snap = await ask({ t: "get" });
      } catch {}
    }
  }
  if (snap && data && snap.key !== data.key) picked.clear();
  if (changed && !snap) picked.clear();
  data = snap;
  draw();
  if (!snap) $("status").textContent = WHERE[place];
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.t !== "reels" || sender.tab?.id !== tabId) return;
  if (data && msg.key !== data.key) picked.clear();
  data = msg;
  draw();
});
chrome.tabs.onActivated.addListener(() => void refresh());
chrome.tabs.onUpdated.addListener((id, info) => {
  if (id === tabId && (info.status === "complete" || info.url)) void refresh();
});
setInterval(() => void refresh(), 30000); // so the break countdown and today's numbers stay current (once, not per tab event)

$("scrollBtn").onclick = () => void ask({ t: data?.running ? "stop" : "scroll" }).then(() => refresh());
for (const id of ["search", "minViews", "sort", "show"])
  $(id).addEventListener("input", () => {
    rows = PAGE_ROWS; // a new filter starts the list from the top again
    draw();
  });
// The most viewed reels that aren't added yet (among those the filters show), as many as Freed adds at once.
// Add them, and the next press picks the next 60: the ones just added are marked and skipped.
$("topBtn").textContent = `Select top ${MAX_SEND} new`;
$("topBtn").onclick = () => {
  const best = shown()
    .filter((r) => !added.has(r.id))
    .sort((a, b) => (b.views || 0) - (a.views || 0))
    .slice(0, MAX_SEND);
  picked.clear();
  for (const r of best) picked.add(r.id);
  draw();
};
$("allBtn").onclick = () => {
  for (const r of shown()) if (!added.has(r.id)) picked.add(r.id); // not the ones you already have
  draw();
};
$("openApp").onclick = async () => {
  if (link === "closed") {
    await chrome.tabs.create({ url: `${APP}added` }); // the bridge is put in when it loads and the marks arrive by themselves
    setTimeout(connect, 4000);
  } else if (link === "silent") {
    for (const id of appTabIds) await chrome.tabs.reload(id);
    setTimeout(connect, 4000);
  } else void connect();
};
$("noneBtn").onclick = () => {
  picked.clear();
  draw();
};

/** Look up the title and caption of the shown reels that have none yet, 2 at a time, through Reel
 *  Feed's own lookup. Runs by itself as reels appear; saved on this computer. */
const failed = new Set();
let redraw = 0;
async function fillInfo(list) {
  if (fetching) return;
  const queue = list.filter((r) => !info[r.id] && !failed.has(r.id));
  if (!queue.length) return;
  fetching = true;
  const one = async (r) => {
    try {
      const res = await fetch(`${APP}api/fb/meta?url=${encodeURIComponent(`https://www.facebook.com/reel/${r.id}/`)}`);
      const j = await res.json();
      if (!j || j.error) throw new Error();
      const t = (j.title || "").trim();
      const cap = (j.caption || "").trim();
      info[r.id] = { t, d: (t && cap.startsWith(t) ? cap.slice(t.length) : cap).trim() };
    } catch {
      failed.add(r.id); // not again this time
    }
    redraw ||= window.setTimeout(() => {
      redraw = 0;
      if (!fetching) return;
      draw();
    }, 600);
  };
  await Promise.all(
    [0, 1].map(async () => {
      for (let r = queue.shift(); r; r = queue.shift()) await one(r);
    }),
  );
  const ids = Object.keys(info);
  if (ids.length > 3000) for (const id of ids.slice(0, ids.length - 3000)) delete info[id];
  await chrome.storage.local.set({ info });
  fetching = false;
  draw(); // and any reels that came meanwhile
}

$("sendBtn").onclick = () => {
  const reels = (data?.reels || []).filter((r) => picked.has(r.id));
  if (!reels.length) return;
  const views = Object.fromEntries(reels.map((r) => [r.id, r.views || 0]));
  // the reels all come from this page's Reels tab, so this page made them
  chrome.tabs.create({ url: handOver(reels.map((r) => r.id), views, data?.page?.reelsTab ? data.page : null) });
  picked.clear();
  draw();
};

void refresh();
