/**
 * The screen you see when the browser extension sends play counts: every video it mentions, what Freed has saved,
 * what the page showed and what will happen to it. Nothing is saved until you confirm; then it can be undone.
 */
import { compact, el } from "./dom";
import { fallbackTitle, reelsTabUrl } from "./fbdata";
import { state } from "./store";
import { confirmDialog } from "./ui";
import { applyViews, type suspiciousViews } from "./viewsupdate";

type Kind = "raise" | "same" | "lower" | "missing";
const WHAT: Record<Kind, string> = {
  raise: "↑ Will be raised",
  same: "Already the same",
  lower: "Kept: Freed already has more",
  missing: "Not in your library",
};

export async function reviewViews(list: { id: string; n: number }[]) {
  const rows = list.map((u) => {
    const m = state.manual.find((x) => x.id === u.id);
    const kind: Kind = !m ? "missing" : u.n > m.v ? "raise" : u.n === m.v ? "same" : "lower";
    return { u, m, kind };
  });
  const count = (k: Kind) => rows.filter((r) => r.kind === k).length;
  const raise = rows.filter((r) => r.kind === "raise");
  const order: Kind[] = ["raise", "same", "lower", "missing"];
  const box = el("div", "views-review");
  for (const r of [...rows].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) {
    const row = el("div", `vr-row vr-${r.kind}`);
    row.append(el("div", "vr-title", r.m ? r.m.t || fallbackTitle(r.m) : `Video ${r.u.id}`));
    row.append(el("div", "vr-nums", r.m ? `Saved ${compact(r.m.v)} → page shows ${compact(r.u.n)}` : `Page shows ${compact(r.u.n)}`));
    row.append(el("div", "vr-what", WHAT[r.kind]));
    box.append(row);
  }
  const body = `The extension checked ${rows.length} video${rows.length === 1 ? "" : "s"} against Facebook's page: ${count("raise")} will be raised, ${count("same")} are already the same, ${count("lower")} kept because Freed has more${count("missing") ? `, ${count("missing")} are not in your library` : ""}. Freed only ever raises a number.`;
  const ok = await confirmDialog({
    title: raise.length ? "Update views?" : "Nothing to change",
    body,
    extra: box,
    confirm: raise.length ? `Update ${raise.length} video${raise.length === 1 ? "" : "s"}` : "",
    cancel: raise.length ? "Cancel" : "Close",
  });
  if (ok) applyViews(raise.map((r) => r.u)); // then a message says what changed, with Undo
}

/**
 * Added reels whose saved views look too low, by page. Open a page's Reels tab and scroll: the browser extension
 * sees each reel's real play count there and offers to update the ones you added.
 */
export function viewsCheck(odd: ReturnType<typeof suspiciousViews>) {
  const box = el("details", "views-check");
  box.append(el("summary", "", `Check views (${odd.length})`));
  box.append(
    el(
      "p",
      "ch-note",
      "These videos have no views saved, or more reactions than views, so the saved views are probably too low. Open the page's Reels tab and scroll: the extension panel there shows an update button for the reels you added.",
    ),
  );
  const groups = new Map<string, ReturnType<typeof suspiciousViews>>();
  for (const o of odd) {
    const key = state.manual.find((m) => m.id === o.id)?.by ?? "";
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  for (const [key, list] of groups) {
    const page = state.fbPages.find((p) => p.key === key);
    const tab = page ? reelsTabUrl(page) : "";
    const head = el("div", "views-page");
    head.append(el("strong", "", `${page?.name ?? "Pages we don't know"} · ${list.length}`));
    if (tab) {
      const a = el("a", "btn sm primary", "Open its Reels tab ↗");
      a.href = tab;
      a.target = "_blank";
      a.rel = "noopener";
      head.append(a);
    }
    box.append(head);
    for (const m of list) {
      const row = el("div", "views-row");
      const a = el("a", "", m.t || "Facebook video");
      a.href = `https://www.facebook.com/reel/${m.id}/`;
      a.target = "_blank";
      a.rel = "noopener";
      row.append(a, el("span", "views-n", `${compact(m.v)} views saved · ${compact(m.l)} reactions`));
      box.append(row);
    }
  }
  return box;
}
