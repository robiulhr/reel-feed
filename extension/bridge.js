/**
 * Runs only on Freed's own site (see manifest.json) — never on Facebook or any other site.
 * The app posts the numbers of the Facebook videos you've already added; this keeps them for the side
 * panel, which marks those reels. Nothing else is read from the page, and nothing is sent anywhere.
 *
 * The panel also puts this script into Freed tabs that were already open when the extension was
 * installed or reloaded (Chrome only adds it to tabs opened afterwards) — so it can run twice in a
 * tab: a copy that's still connected just asks the app again.
 */
(() => {
  const alive = () => {
    try {
      return !!chrome.runtime?.id;
    } catch {
      return false; // the extension was reloaded: this copy is cut off
    }
  };
  const hello = () => window.postMessage({ source: "reel-feed-ext", t: "hello" }, location.origin);

  const prev = window.__reelFeedBridge;
  if (prev && typeof prev.alive === "function" && prev.alive()) return hello(); // already listening

  const onMessage = (e) => {
    if (!alive()) return window.removeEventListener("message", onMessage); // stop quietly after a reload
    if (e.source !== window || e.origin !== location.origin) return; // only this page, from this site
    const d = e.data;
    if (!d || d.source !== "reel-feed-app" || d.t !== "library" || !Array.isArray(d.ids)) return;
    const ids = d.ids.filter((x) => typeof x === "string" && /^\d{5,25}$/.test(x)).slice(0, 50000);
    // reels whose saved views look too low (the panel lists them to check): only plain fields, capped
    const flagged = (Array.isArray(d.flagged) ? d.flagged : [])
      .filter((f) => f && typeof f.id === "string" && /^\d{5,25}$/.test(f.id))
      .slice(0, 200)
      .map((f) => ({ id: f.id, t: String(f.t || "").slice(0, 120), v: Number(f.v) || 0, l: Number(f.l) || 0 }));
    // what Freed has saved as each reel's views (the panel compares it with the page's numbers): plain numbers only, capped
    const views = {};
    if (d.views && typeof d.views === "object") {
      for (const [id, n] of Object.entries(d.views).slice(0, 5000)) {
        if (/^\d{5,25}$/.test(id) && typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 5e9) views[id] = Math.round(n);
      }
    }
    try {
      chrome.storage.local.set({ library: { ids, flagged, views, at: Date.now() } });
    } catch {}
  };
  window.addEventListener("message", onMessage);
  window.__reelFeedBridge = { alive };
  hello(); // the app may have opened before this script was there: ask it to send the list
})();
