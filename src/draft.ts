/**
 * Unsent writing survives a reload: the phone can drop the page while you look at something else, and a redraw can
 * rebuild a form. What you typed is kept on this device for a day, in the field's own key, and put back when it is empty.
 */
const PREFIX = "rf.draft.";
const KEEP_MS = 24 * 3600 * 1000;

export function keepDraft(field: HTMLInputElement | HTMLTextAreaElement, key: string, replace = false) {
  try {
    const d = JSON.parse(localStorage.getItem(PREFIX + key) ?? "null") as { v: string; at: number } | null;
    if (d && Date.now() - d.at < KEEP_MS && (replace || !field.value)) {
      field.value = d.v;
      field.dispatchEvent(new Event("input"));
    }
  } catch {
    /* no storage: nothing to restore */
  }
  field.addEventListener("input", () => {
    try {
      if (field.value) localStorage.setItem(PREFIX + key, JSON.stringify({ v: field.value, at: Date.now() }));
      else localStorage.removeItem(PREFIX + key);
    } catch {
      /* storage full or blocked */
    }
  });
}

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}
