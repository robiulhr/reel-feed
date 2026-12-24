/** The ad-type picker (Famous Brand Ads): for the filter (with All) and for fixing a video's type. Loaded when used. */
import { AD_TYPES } from "./adtype";
import { btn, el } from "./dom";
import { confirmDialog } from "./ui";

/** Resolves the picked type ("" = All, or back to automatic), or null if closed. Tapping a type picks it at once. */
export async function pickAd(o: { title: string; current: string; all?: boolean; note?: string; autoLabel?: string }) {
  let picked: string | null = null;
  const box = el("div", "adpick");
  if (o.note) box.append(el("p", "ch-note", o.note));
  const chips = el("div", "catpick-chips");
  chips.setAttribute("role", "group");
  chips.setAttribute("aria-label", o.title);
  const opts: [string, string][] = [...(o.all ? [["", "All"] as [string, string]] : []), ...AD_TYPES];
  if (o.autoLabel) opts.push(["", o.autoLabel]);
  for (const [k, label] of opts) {
    const b = btn(
      label,
      () => {
        picked = k;
        // close the dialog: its Close button (the pick is kept)
        (box.closest(".dlg")?.querySelector(".dlg-actions .btn") as HTMLButtonElement | null)?.click();
      },
      `chip${k === o.current && (k || o.all) ? " on" : ""}`,
    );
    b.setAttribute("aria-pressed", String(k === o.current && (!!k || !!o.all)));
    chips.append(b);
  }
  box.append(chips);
  await confirmDialog({ title: o.title, extra: box, confirm: "", cancel: "Close", variant: "sheet" });
  return picked;
}
