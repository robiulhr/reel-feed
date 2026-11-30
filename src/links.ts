/**
 * Real links for things that open inside the app, so the browser's own link tools work on them: open in a new tab
 * (Ctrl/Cmd-click, middle-click, long-press → "Open in new tab"), copy the link address, drag it. A plain tap still
 * runs the app's own handler, so nothing changes for it.
 */
import { el } from "./dom";

export function link(cls: string, href: string, go: () => void, text?: string): HTMLAnchorElement {
  const a = el("a", cls, text) as HTMLAnchorElement;
  a.href = href;
  a.draggable = false;
  a.addEventListener("click", (e) => {
    // with a modifier the browser opens it its own way (new tab / window)
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go();
  });
  return a;
}
