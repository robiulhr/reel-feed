/** Menu → Drafts: writing you started and didn't finish (kept on this device for a week). */
import { ago, btn, el } from "./dom";
import { clearDraft, listDrafts } from "./draft";

export function renderDrafts(body: HTMLElement, rerender: () => void, nav: { open(tab: string): void; close(): void }) {
  const drafts = listDrafts();
  body.append(
    el(
      "p",
      "ch-note",
      "Anything you were writing and didn't save is kept here on this device for a week. It's put back into the box when you open it again, and it goes away once you save.",
    ),
  );
  if (!drafts.length) {
    body.append(el("p", "notes-empty", "Nothing unfinished. 🎉"));
    return;
  }
  for (const d of drafts) {
    const card = el("article", "note-card");
    card.append(
      el("div", "u-h", d.title),
      el("div", "note-card-text", d.v.length > 240 ? `${d.v.slice(0, 240)}…` : d.v),
      el("div", "ch-note", `${ago(Math.floor(d.at / 1000))}`),
    );
    const acts = el("div", "note-card-actions");
    acts.append(
      btn("Continue", () => void resume(d.key, d.title, nav), "btn sm primary"),
      btn("Discard", () => {
        clearDraft(d.key);
        if (d.key.startsWith("topic-link:")) clearDraft(d.key.replace("topic-link:", "topic-linkx:"));
        rerender();
      }),
    );
    card.append(acts);
    body.append(card);
  }
}

/** Takes you back to where the writing belongs; the box fills itself from the draft. */
async function resume(key: string, title: string, nav: { open(tab: string): void; close(): void }) {
  const [kind, id = ""] = key.split(/:(.*)/s);
  if (kind === "note") {
    nav.close();
    const { editNote } = await import("./notes");
    await editNote(id, title);
    return;
  }
  if (kind.startsWith("topic-")) {
    const { showTopic } = await import("./topics");
    showTopic(id);
  }
  nav.open("topics");
}
