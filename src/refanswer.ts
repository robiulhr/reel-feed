/**
 * Animated Video References: your ✓ belongs / ✗ doesn't answers — the two buttons in the ⋯ menu, and the box on
 * Menu → Sorting that saves the answers as a file. Loaded only when used. (What an answer does: animref.ts.)
 */
import { ANIMREF_ID, ANIMREF_NAME, refAuto, refMode } from "./animref";
import { btn, el } from "./dom";
import { dropCurrent, feed } from "./feed";
import { videoCats } from "./rank";
import { answersFile } from "./refanswerfile";
import { act, state } from "./store";
import type { Dataset, Short } from "./types";
import { toast } from "./ui";

const AUTO = { 2: "brand & marketing", 1: "business", 0: "not about brands" } as const;

/** Fills the ⋯ menu's row for the video on screen: how it is sorted now, and which button is your answer. */
export function fillRefRow(row: HTMLElement, s: Short) {
  const mine = state.refFix[s.id];
  // (one line on the smallest phone, so the buttons don't move when this arrives)
  row.querySelector("span")!.textContent =
    `🎞️ Video References: ${mine === undefined ? AUTO[refAuto(s, videoCats(s, state))] : "your answer"}`;
  row.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
    const on = mine === (b.dataset.a === "refyes" ? 1 : 0);
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
}

export function answerRef(s: Short, a: 0 | 1) {
  const before = state.refFix[s.id];
  const next = before === a ? null : a; // the same answer again = back to automatic
  act({ t: "refFix", id: s.id, a: next });
  toast(next === 1 ? "✓ Belongs in the list" : next === 0 ? "✗ Taken out of the list" : "Back to automatic sorting", {
    label: "Undo",
    run: () => {
      act({ t: "refFix", id: s.id, a: before ?? null });
      toast("Undone");
    },
  });
  // watching the list, and it no longer shows this one ("All videos" does): on to the next
  if (next === 0 && state.list === ANIMREF_ID && refMode() !== 0 && !feed.ctx && feed.cur === s) dropCurrent();
}

/** How many videos you said ✓ / ✗ to, and the button that saves the answers. Nothing until you have answered one. */
export function answersBox(sets: Dataset[]): HTMLElement | undefined {
  const all = Object.values(state.refFix);
  if (!all.length) return undefined;
  const yes = all.filter(Boolean).length;
  const box = el("div", "sort-answers");
  box.append(
    el(
      "p",
      "ch-note",
      `${ANIMREF_NAME}: you said ✓ to ${yes} and ✗ to ${all.length - yes}. Your answers already count. Save them as a file to teach the sorting of new videos too.`,
    ),
    btn(
      "⬇ Save my answers as a file",
      async () => {
        const f = answersFile(sets, state.refFix);
        (await import("./activity")).download("animated-video-answers.tsv", f.text);
        toast(`${f.n} answer${f.n === 1 ? "" : "s"} saved to your downloads`);
      },
      "btn sm",
    ),
  );
  return box;
}
