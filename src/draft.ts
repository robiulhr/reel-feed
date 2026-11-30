/**
 * Unsent writing survives: the phone can drop the page while you look at something else, and a redraw can rebuild a
 * form. What you typed is kept on this device for a week, under the field's own key, and put back when the field is
 * empty. Menu → Drafts lists what is unfinished. (Only on this device: your saved notes are what syncs.)
 */
const PREFIX = "rf.draft.";
const KEEP_MS = 7 * 24 * 3600 * 1000;

export interface Draft {
  key: string;
  v: string;
  at: number;
  title: string; // what it is, for the Drafts list
}

interface Stored {
  v: string;
  at: number;
  title?: string;
}

const read = (key: string): Stored | null => {
  try {
    const d = JSON.parse(localStorage.getItem(PREFIX + key) ?? "null") as Stored | null;
    return d && typeof d.v === "string" && Date.now() - d.at < KEEP_MS ? d : null;
  } catch {
    return null;
  }
};

export function keepDraft(field: HTMLInputElement | HTMLTextAreaElement, key: string, opts: { replace?: boolean; title?: string } = {}) {
  const d = read(key);
  if (d && (opts.replace || !field.value)) {
    field.value = d.v;
    field.dispatchEvent(new Event("input"));
  }
  let hint: HTMLElement | undefined;
  field.addEventListener("input", () => {
    try {
      if (field.value.trim()) localStorage.setItem(PREFIX + key, JSON.stringify({ v: field.value, at: Date.now(), title: opts.title }));
      else localStorage.removeItem(PREFIX + key);
    } catch {
      /* storage full or blocked */
    }
    // a small "Draft saved" under a big writing box (not in dialogs, which say how they save)
    if (field instanceof HTMLTextAreaElement && !field.closest(".dlg") && field.parentElement) {
      if (!hint) {
        hint = document.createElement("div");
        hint.className = "ch-note draft-hint";
        field.after(hint);
      }
      hint.textContent = field.value.trim() ? "Draft saved on this device" : "";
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

/** Everything unfinished, newest first (second fields of a form are left out: the first one stands for the form). */
export function listDrafts(): Draft[] {
  const out: Draft[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(PREFIX)) continue;
      const key = k.slice(PREFIX.length);
      if (key.startsWith("topic-linkx:")) continue;
      const d = read(key);
      if (!d) {
        localStorage.removeItem(k); // older than a week
        i--;
        continue;
      }
      if (d.v.trim()) out.push({ key, v: d.v, at: d.at, title: d.title ?? "Unfinished writing" });
    }
  } catch {
    /* no storage */
  }
  return out.sort((a, b) => b.at - a.at);
}
