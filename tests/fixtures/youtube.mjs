/**
 * A pretend YouTube for the refresh scripts (loaded before them with --import, see tests/worker/refresh.test.ts).
 * Two channels, A and B, with a few Shorts and 20 long videos (4 pages of 5) each.
 * MODE: ok | shortsfail (A's Shorts list answers 500) | lag (A's Shorts list doesn't have the new one yet)
 *     | digfail (page 3 of A's long videos answers 500) | quota (the day's allowance is used up)
 * NEW=1: both channels have just posted a new Short (its id ends in 99).
 */
const MODE = process.env.MODE;
const NEW = process.env.NEW === "1";
const id = (c, i) => `${c}vid${String(i).padStart(7, "0")}`;
const json = (status, body) => new Response(JSON.stringify(body), { status });
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...a) => realTimeout(fn, Math.min(ms, 5), ...a); // no waiting between retries

globalThis.fetch = async (input) => {
  const u = new URL(input);
  const q = u.searchParams;
  if (u.pathname.includes("feeds")) {
    const c = q.get("channel_id")[2];
    const ids = [...(NEW ? [99] : []), 1, 2, 3].map((i) => id(c, i));
    return new Response(ids.map((x) => `<yt:videoId>${x}</yt:videoId>`).join(""));
  }
  if (MODE === "quota") return json(403, { error: { errors: [{ reason: "quotaExceeded" }] } });
  if (u.pathname.endsWith("/channels"))
    return json(200, {
      items: q
        .get("id")
        .split(",")
        .map((x) => ({ id: x, snippet: { title: x[2] }, statistics: { subscriberCount: "5" } })),
    });
  if (u.pathname.endsWith("/playlistItems")) {
    const list = q.get("playlistId");
    const page = q.get("pageToken");
    const c = list[4];
    const items = (ns) => ns.map((n) => ({ contentDetails: { videoId: id(c, n) } }));
    if (list.startsWith("UULF")) {
      if (MODE === "digfail" && page === "p3" && c === "a") return json(500, {});
      const n = page ? Number(page[1]) : 1;
      return json(200, { items: items([0, 1, 2, 3, 4].map((i) => n * 10 + i)), nextPageToken: n < 4 ? `p${n + 1}` : undefined });
    }
    if (MODE === "shortsfail" && c === "a") return json(500, {});
    return json(200, { items: items([...(NEW && !(MODE === "lag" && c === "a") ? [99] : []), 1, 2, 3]) });
  }
  if (u.pathname.endsWith("/videos"))
    return json(200, {
      items: q
        .get("id")
        .split(",")
        .map((x) => ({
          id: x,
          snippet: { title: `Ad ${x}`, publishedAt: new Date(Date.now() - 864e5).toISOString() },
          statistics: { viewCount: "100" },
          contentDetails: { duration: "PT10M" },
          status: { embeddable: true },
        })),
    });
  throw new Error(`Unexpected request in test: ${u}`);
};
