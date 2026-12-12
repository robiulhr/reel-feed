/**
 * "Skip ahead" on Home: three buttons that jump the Shorts row over 25, 50 or 100 Shorts (or the numbers you set).
 * Kept in its own file: it loads the first time you tap Skip.
 */
import { btn, el } from "./dom";
import { persist, state } from "./store";

const MAX = 5000;

/** Opens or closes the bar of skip buttons under the Shorts header. `go(n)` does the jump (n below zero: back). */
export function toggleSkipBar(bar: HTMLElement, opener: HTMLButtonElement, go: (n: number) => void) {
  if (!bar.hidden) {
    bar.hidden = true;
    opener.setAttribute("aria-expanded", "false");
    return;
  }
  let editing = false;
  const draw = () => {
    bar.replaceChildren();
    bar.append(el("span", "home-skip-l", "Skip"));
    state.skip.forEach((n, i) => {
      if (!editing) {
        // each number is a pair: back and forward
        const pair = el("span", "home-skip-pair");
        pair.append(
          btn(`−${n}`, () => go(-n), "home-more"),
          btn(`+${n}`, () => go(n), "home-more"),
        );
        bar.append(pair);
        return;
      }
      const f = el("input", "home-skip-in");
      f.type = "number";
      f.min = "1";
      f.max = String(MAX);
      f.value = String(n);
      f.inputMode = "numeric";
      f.setAttribute("aria-label", `Skip button ${i + 1}: how many Shorts`);
      f.dataset.ownEnter = "1";
      const save = () => {
        const v = Math.round(Number(f.value));
        if (Number.isFinite(v) && v >= 1 && v <= MAX && v !== state.skip[i]) {
          state.skip = state.skip.map((x, k) => (k === i ? v : x));
          persist();
        } else f.value = String(state.skip[i]);
      };
      f.onchange = save;
      f.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          save();
          editing = false;
          draw();
        }
      };
      bar.append(f);
    });
    bar.append(
      btn(
        editing ? "Done" : "✎ Edit",
        () => {
          editing = !editing;
          draw();
        },
        "home-more",
      ),
    );
  };
  draw();
  bar.hidden = false;
  opener.setAttribute("aria-expanded", "true");
}
