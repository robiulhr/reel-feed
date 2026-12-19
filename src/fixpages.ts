/**
 * Fill in the missing pages: added videos that have no Facebook page (or one that was deleted) are looked up
 * again, one by one, and given their page (and a title / views if those are empty too). Facebook's limit
 * (40 lookups a minute) is waited out by itself; what the lookup can't find is listed so a page can be picked
 * by hand. One Undo puts everything back. Loaded only when used (its own small file).
 */
import { btn, el } from "./dom";
import { refreshManual } from "./feed";
import { fbVideoDialog, lookupFb, openOnFacebook, savePage } from "./manual";
import { act, type ManualVideo, state } from "./store";
import { confirmDialog, toast } from "./ui";

const AT_ONCE = 3;
const BATCH = 10; // videos looked up per press, to stay well inside Facebook's limits

/** Added videos whose page is missing. */
export const withoutPage = () => state.manual.filter((m) => !state.fbPages.some((p) => p.key === m.by));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fixMissingPages(after: () => void) {
  const todo = withoutPage();
  if (!todo.length) return void toast("Every video already has its page");
  const box = el("div", "fixpages");
  const status = el("p", "ch-note");
  status.setAttribute("aria-live", "polite");
  const bar = el("progress") as HTMLProgressElement;
  bar.max = todo.length;
  bar.value = 0;
  bar.hidden = true;
  const left = el("div", "fixpages-left");
  const start = btn(
    todo.length > BATCH ? `Look up the first ${BATCH}` : `Look up ${todo.length} video${todo.length === 1 ? "" : "s"}`,
    () => void run(),
    "btn primary",
  );
  status.textContent = `${todo.length} added video${todo.length === 1 ? " has" : "s have"} no page. Freed asks Facebook who made each one and fills the page in (and the title or views if they're empty). If Facebook's limit is reached it waits and carries on by itself — it does ${BATCH} at a time, to stay safe — press the button again for the next ones. Keep this window open.`;
  box.append(status, bar, start, left);

  let closed = false;
  const before: ManualVideo[] = []; // each video as it was
  const failed: ManualVideo[] = [];
  let found = 0;
  const tried = new Set<string>(); // looked up already (found or not), so the next press moves on
  let stopped = "";

  const say = (t: string) => {
    status.textContent = t;
  };

  async function run() {
    start.hidden = true;
    bar.hidden = false;
    left.replaceChildren();
    failed.length = 0;
    stopped = "";
    const queue = withoutPage()
      .filter((m) => !tried.has(m.id))
      .slice(0, BATCH);
    bar.max = queue.length;
    bar.value = 0;
    let until = 0;
    let n = 0;
    const worker = async () => {
      while (!closed && !stopped) {
        while (Date.now() < until && !closed) {
          say(`Facebook's limit reached — waiting ${Math.ceil((until - Date.now()) / 1000)} s, then carrying on…`);
          await sleep(500);
        }
        const m = queue.shift();
        if (!m || closed) return;
        const r = await lookupFb(m.url);
        if ("error" in r) {
          if (/midnight|used up/i.test(r.error))
            stopped = "Today's Facebook limit is used up. It starts again at midnight (UTC); press the button again then.";
          else if (/slow down|try again in/i.test(r.error)) {
            queue.unshift(m);
            const s = Number(/in (\d+) second/i.exec(r.error)?.[1] ?? 30);
            until = Math.max(until, Date.now() + (s + 1) * 1000);
            continue;
          } else failed.push(m);
        } else if (!r.page) failed.push(m);
        else {
          const cur = state.manual.find((x) => x.id === m.id);
          if (cur) {
            const by = savePage(r.page.name, r.page.path ? `https://www.facebook.com${r.page.path}` : "");
            if (by) {
              before.push(cur);
              act(
                { t: "manEdit", v: { ...cur, by, t: cur.t || r.title || "", v: cur.v || r.views || 0, l: cur.l || r.reactions || 0 } },
                { quiet: true },
              );
              found++;
            } else failed.push(m);
          }
        }
        tried.add(m.id);
        bar.value = ++n;
        say(`Looked up ${n} of ${bar.max} · ${found} filled in${failed.length ? ` · ${failed.length} not found` : ""}`);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    if (closed) return;
    refreshManual();
    after();
    bar.hidden = true;
    const rest = withoutPage();
    const next = rest.filter((m) => !tried.has(m.id));
    const unfound = rest.filter((m) => tried.has(m.id));
    say(stopped || `Done: ${found} filled in${rest.length ? `, ${rest.length} still without a page` : " — every video has its page now"}.`);
    if (rest.length) {
      start.textContent = next.length ? `Look up the next ${Math.min(BATCH, next.length)}` : "Try again";
      start.hidden = !next.length && !stopped;
      listLeft(unfound);
    }
  }

  /** What Facebook couldn't say: pick a page you already have, or open the video / edit it. */
  function listLeft(list: ManualVideo[]) {
    left.replaceChildren();
    if (!list.length) return;
    left.append(el("p", "ch-note", "Not found — pick a page for each (or open it to see who made it):"));
    for (const m of list.slice(0, 100)) {
      const row = el("div", "fixpages-row");
      row.append(el("div", "fixpages-title", m.t || `Facebook video ${m.id}`));
      const sel = el("select");
      sel.setAttribute("aria-label", `Page for ${m.t || m.id}`);
      sel.append(new Option("Pick a page…", ""));
      for (const p of state.fbPages) sel.append(new Option(p.name, p.key));
      sel.onchange = () => {
        const cur = state.manual.find((x) => x.id === m.id);
        if (!cur || !sel.value) return;
        before.push(cur);
        act({ t: "manEdit", v: { ...cur, by: sel.value } }, { quiet: true });
        found++;
        row.remove();
        refreshManual();
        after();
      };
      row.append(
        sel,
        btn("↗", () => openOnFacebook(m.url)),
        btn("✎ Edit", async () => {
          if (await fbVideoDialog({ edit: m })) {
            row.remove();
            after();
          }
        }),
      );
      left.append(row);
    }
    if (list.length > 100)
      left.append(el("p", "ch-note", `…and ${list.length - 100} more. Pick pages for these, then press the button again.`));
  }

  await confirmDialog({ title: "Fill in the missing pages", extra: box, confirm: "", cancel: "Close" });
  closed = true;
  if (before.length) {
    const prev = [...before];
    refreshManual();
    after();
    toast(
      `Pages filled in on ${prev.length} video${prev.length === 1 ? "" : "s"}`,
      {
        label: "Undo",
        run: () => {
          for (const m of prev.reverse()) act({ t: "manEdit", v: m }, { quiet: true });
          refreshManual();
          after();
        },
      },
      8000,
    );
  }
}
