/**
 * Topic reminders in the app (the rules are in reminderdata.ts, the setting is on each topic's page).
 *  - Home shows a "Reminders" card for every reminder that is on, all the time, until the topic is Made.
 *  - When you open the app (or come back to it on a new day) it says it again, once every few days per topic,
 *    as you chose. It only works while the app is open: Freed can't wake your phone up by itself.
 * Loaded only when a topic has a reminder (its own small file).
 */
import { btn, el } from "./dom";
import { openPanel } from "./panels";
import { activeReminders, dayLabel, localDay, toNag, whenText } from "./reminderdata";
import { state } from "./store";
import { toast } from "./ui";

const KEY = "rf.remind"; // topic id -> the day it was last said (this device only)
const lastSaid = (): Record<string, string> => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
};

async function openTopic(id: string) {
  const m = await import("./topics");
  m.showTopic(id);
  openPanel("topics");
}

/** Home: the reminders that are on, with Open and ✓ Made. */
export function renderReminderCard(host: HTMLElement) {
  const list = activeReminders(state.topics);
  host.hidden = !list.length;
  host.replaceChildren();
  if (!list.length) return;
  host.append(el("h2", "home-h", "🔔 Reminders"));
  for (const d of list) {
    const row = el("div", `remind-row${d.left < 0 ? " late" : ""}`);
    const txt = el("div", "remind-txt");
    txt.append(el("div", "remind-name", d.t.name), el("div", "ch-note", `${whenText(d.left)} · ${dayLabel(d.t.rm.due)}`));
    const open = btn("Open", () => void openTopic(d.t.id), "btn sm");
    open.setAttribute("aria-label", `Open the topic ${d.t.name}`);
    const made = btn(
      "✓ Made",
      async () => {
        const m = await import("./topics");
        const before = d.t.st;
        m.editTopic(d.t, { st: "made" });
        renderReminderCard(host);
        toast("Marked as made — the reminder stops", {
          label: "Undo",
          run: () => {
            const t = state.topics.find((x) => x.id === d.t.id);
            if (t) m.editTopic(t, { st: before });
            renderReminderCard(host);
          },
        });
      },
      "btn sm primary",
    );
    made.setAttribute("aria-label", `Mark ${d.t.name} as made`);
    row.append(txt, open, made);
    host.append(row);
  }
}

function say() {
  const today = localDay();
  const due = toNag(activeReminders(state.topics, today), lastSaid(), today);
  if (!due.length) return;
  try {
    const said = lastSaid();
    for (const d of due) said[d.t.id] = today;
    localStorage.setItem(KEY, JSON.stringify(said));
  } catch {
    /* storage blocked: it just says it again next time */
  }
  const first = due[0];
  toast(
    `🔔 ${first.t.name}: ${whenText(first.left)}${due.length > 1 ? ` (+${due.length - 1} more reminder${due.length > 2 ? "s" : ""})` : ""}`,
    { label: "Open", run: () => void openTopic(first.t.id) },
    10000,
  );
}

let watching = false;
/** Says it now if it is time, and again whenever you come back to the app on a later day. */
export function nagOnOpen() {
  say();
  if (watching) return;
  watching = true;
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) say();
  });
}
