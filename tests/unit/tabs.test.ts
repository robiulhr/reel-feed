import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ManualVideo } from "../../src/store";

/**
 * Several Freed tabs open at once (the browser extension opens a new one for every batch of videos).
 * Each tab holds its own copy of your data and saves it to the same place on the device, so without care
 * the last tab to save wipes what the others added. Every `open()` below is one tab: a fresh copy of the
 * store that reads what's on the device when it starts, like a real tab does.
 */
const tabs: { flushPersist: () => void }[] = [];
const open = async () => {
  vi.resetModules();
  const tab = await import("../../src/store");
  tabs.push(tab);
  return tab;
};
const video = (id: string, at: number): ManualVideo => ({
  id,
  url: `https://www.facebook.com/reel/${id}/`,
  t: `Video ${id}`,
  note: "",
  by: "",
  cats: ["ads"],
  lists: [],
  lg: "en",
  at,
  v: 1,
  l: 1,
});
const ids = (s: { state: { manual: { id: string }[] } }) => s.state.manual.map((m) => m.id).sort();
const storageEvent = (key = "ecomgy-reel-feed.v1") => window.dispatchEvent(new StorageEvent("storage", { key }));

beforeEach(() => {
  for (const t of tabs.splice(0)) t.flushPersist(); // earlier tests' tabs: nothing left to write during this one
  localStorage.clear();
});

describe("several tabs saving to the same device", () => {
  it("a tab that was open earlier doesn't wipe what another tab added", async () => {
    const a = await open();
    const b = await open(); // both opened with nothing saved
    a.act({ t: "manAdd", v: video("100000000001", 10) });
    a.flushPersist();
    b.act({ t: "manAdd", v: video("100000000002", 20) }); // b never heard about the first one
    b.flushPersist();
    const reloaded = await open();
    expect(ids(reloaded)).toEqual(["100000000001", "100000000002"]);
    expect(reloaded.pending.filter((o) => o.t === "manAdd").length).toBe(2); // and both are still waiting to sync
  });

  it("many tabs, many videos: nothing is lost (the 500-video case)", async () => {
    const tabs = [await open(), await open(), await open()];
    let n = 0;
    for (let round = 0; round < 6; round++) {
      for (const t of tabs) {
        for (let i = 0; i < 30; i++) t.act({ t: "manAdd", v: video(String(200000000000 + n++), n) });
        t.flushPersist();
      }
    }
    const reloaded = await open();
    expect(reloaded.state.manual.length).toBe(540);
    expect(new Set(reloaded.state.manual.map((m) => m.id)).size).toBe(540);
  });

  it("a delete in one tab isn't undone by another tab that still had the video", async () => {
    const a = await open();
    a.act({ t: "manAdd", v: video("100000000001", 10) });
    a.flushPersist();
    const b = await open(); // opens with the video
    b.act({ t: "manDel", id: "100000000001" });
    b.flushPersist();
    a.act({ t: "manAdd", v: video("100000000002", 20) }); // a still shows the old video
    a.flushPersist();
    const reloaded = await open();
    expect(ids(reloaded)).toEqual(["100000000002"]);
  });

  it("the other tab sees the change at once (the browser's storage event) and refreshes the screen", async () => {
    const a = await open();
    const seen = vi.fn();
    a.onOtherTab(seen);
    const b = await open();
    b.act({ t: "manAdd", v: video("100000000003", 30) });
    b.flushPersist();
    storageEvent(); // what the browser tells the other tabs
    await vi.waitFor(() => expect(ids(a)).toEqual(["100000000003"]));
    await vi.waitFor(() => expect(seen).toHaveBeenCalled()); // a moment later
    // taking it in doesn't write anything back (no ping-pong between tabs)
    const before = localStorage.getItem("ecomgy-reel-feed.v1");
    storageEvent();
    await new Promise((r) => setTimeout(r, 50));
    expect(localStorage.getItem("ecomgy-reel-feed.v1")).toBe(before);
  });

  it("this tab's own unsaved change survives taking in another tab's", async () => {
    const a = await open();
    const b = await open();
    a.act({ t: "manAdd", v: video("100000000004", 40) }); // not saved yet (the 300 ms wait)
    b.act({ t: "manAdd", v: video("100000000005", 50) });
    b.flushPersist();
    storageEvent();
    await vi.waitFor(() => expect(ids(a)).toEqual(["100000000004", "100000000005"]));
    a.flushPersist();
    const reloaded = await open();
    expect(ids(reloaded)).toEqual(["100000000004", "100000000005"]);
  });
});

describe("changes one tab has uploaded", () => {
  const tell = async () => {
    storageEvent();
    await new Promise((r) => setTimeout(r, 30));
  };
  const kinds = (s: { pending: { t: string }[] }) => s.pending.map((o) => o.t).filter((t) => t !== "activity");
  /** What a sync does in the end: the waiting changes are in the cloud. */
  const upload = (s: Awaited<ReturnType<typeof open>>) => {
    s.markUploaded(s.pending.slice());
    s.persist();
    s.flushPersist();
  };

  it("aren't kept to upload again by the other tabs, now or after a reload", async () => {
    const a = await open();
    const b = await open();
    a.act({ t: "save", id: "v1" });
    a.flushPersist();
    await tell();
    expect(kinds(b)).toEqual(["save"]); // b keeps it too, in case a is closed before it can upload
    upload(a);
    await tell();
    expect(a.pending.length).toBe(0);
    expect(b.pending.length).toBe(0); // before: b sent it again later, over whatever the phone did since
    b.act({ t: "hide", h: "@x" });
    b.flushPersist();
    expect(kinds(await open())).toEqual(["hide"]);
  });

  it("save, take out, save again: the last one counts in every tab", async () => {
    const a = await open();
    const b = await open();
    for (const t of ["save", "unsave", "save"] as const) {
      a.act({ t, id: "v1" });
      a.flushPersist();
      await tell();
    }
    expect(kinds(b)).toEqual(["save", "unsave", "save"]);
    const cloud = b.fromFile(null);
    for (const op of b.pending) b.applyOp(cloud, op);
    expect(cloud.saved).toEqual(["v1"]);
  });

  it("two tabs writing at the same moment: neither change is lost", async () => {
    const a = await open();
    const b = await open();
    b.act({ t: "hide", h: "@b" });
    b.flushPersist();
    // a wrote without having seen b's change yet
    a.act({ t: "hide", h: "@a" });
    localStorage.setItem("ecomgy-reel-feed.pending", JSON.stringify([{ t: "hide", h: "@a", q: "tabA:1" }]));
    await tell();
    expect(kinds(b).length).toBe(2);
    b.persist();
    b.flushPersist();
    expect((await open()).pending.filter((o) => o.t === "hide").length).toBe(2);
  });

  it("taking something out isn't undone by another tab that saved while it still had it", async () => {
    const a = await open();
    a.act({ t: "save", id: "v1" });
    a.flushPersist();
    const b = await open();
    upload(a);
    a.act({ t: "unsave", id: "v1" }); // not written to the device yet
    b.act({ t: "hide", h: "@x" });
    b.flushPersist(); // b still has v1 saved
    await tell();
    expect(a.state.saved).toEqual([]);
  });

  it("the numbers stay out of your data, and changes waiting from an older version are kept", async () => {
    localStorage.setItem(
      "ecomgy-reel-feed.pending",
      JSON.stringify([
        { t: "save", id: "old1" },
        { t: "manAdd", v: video("100000000009", 9) },
      ]),
    );
    const a = await open();
    const b = await open();
    expect(kinds(a)).toEqual(["save", "manAdd"]);
    a.act({ t: "api", at: 1, units: 2, what: "x" });
    a.flushPersist();
    await tell();
    expect(b.pending.length).toBe(3); // the older ones weren't doubled
    const cloud = a.fromFile(null);
    for (const op of a.pending) a.applyOp(cloud, op);
    expect(JSON.stringify(cloud)).not.toContain('"q"');
    expect(JSON.stringify(a.pending)).not.toContain('"q"');
    upload(a);
    await tell();
    expect(b.pending.length).toBe(0);
  });
});

describe("when the device can't save", () => {
  it("says so (once) instead of failing silently", async () => {
    const s = await open();
    const warn = vi.fn();
    s.onSaveFailed(warn);
    const full = vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    try {
      s.act({ t: "manAdd", v: video("100000000006", 60) });
      s.flushPersist();
      s.act({ t: "manAdd", v: video("100000000007", 70) });
      s.flushPersist();
    } finally {
      full.mockRestore();
    }
    expect(warn).toHaveBeenCalledTimes(1);
    s.act({ t: "manAdd", v: video("100000000008", 80) });
    s.flushPersist(); // storage works again: everything since is saved
    const reloaded = await open();
    expect(ids(reloaded)).toEqual(["100000000006", "100000000007", "100000000008"]);
  });
});
