import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { call, type Fake, login, setup } from "./harness";

/** Cloudflare's free plan takes 1,000 writes a day into the small shared store, then refuses the rest. */
let f: Fake;
let s: string;
let writes: string[];
const fill = () => {
  f.kv.put = async () => {
    throw new Error("KV put() limit exceeded for the day.");
  };
};
beforeEach(async () => {
  f = setup();
  s = await login(f);
  writes = [];
  const put = f.kv.put.bind(f.kv);
  f.kv.put = async (k, v) => {
    writes.push(k);
    return put(k, v);
  };
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const save = (sha: string | null, rid: string, x = "{}") =>
  call(f, "PUT", "/state2", { session: s, rid, body: { content: Buffer.from(x).toString("base64"), sha, message: "Sync from phone" } });

describe("saving your data doesn't use the daily writes", () => {
  it("a day of background saves writes nothing to the store", async () => {
    let sha: string | null = (await save(null, "req-first-1")).body.sha;
    writes.length = 0; // (the first save may note when the GitHub key expires)
    for (let i = 0; i < 50; i++) {
      const r = await save(sha, `req-number-${i}`);
      expect(r.status).toBe(200);
      sha = r.body.sha;
    }
    expect(writes).toEqual([]);
  });

  it("saves still work when the store is full", async () => {
    fill();
    const r = await save(null, "req-when-full");
    expect(r.status).toBe(200);
    expect(f.ghWrites()).toBe(1);
  });

  it("a save that worked but whose answer came too late: asking again says 'saved', not 'someone else was first'", async () => {
    const first = await save(null, "req-too-late");
    const again = await save(null, "req-too-late"); // the app never saw the first answer
    expect(again.status).toBe(200);
    expect(again.body.sha).toBe(first.body.sha);
    expect(f.ghWrites()).toBe(2); // the second was refused by GitHub, nothing was written twice
    expect((await save(null, "req-other-device")).status).toBe(409); // a real conflict is still one
  });
});

describe("when the store is full", () => {
  it("adding a channel still works", async () => {
    fill();
    const body = { ops: [{ op: "add", channel: { name: "New", handle: "@newone", cats: ["ads"] } }] };
    const r = await call(f, "POST", "/channels", { session: s, rid: "req-add-full", body });
    expect(r.status).toBeLessThan(500);
  });

  it("a channel preview seen before still opens; a new one is answered once, then paid actions wait", async () => {
    const id = "UCpricing00000000000000a";
    expect((await call(f, "POST", "/channel-shorts", { session: s, body: { id } })).status).toBe(200);
    fill();
    expect((await call(f, "POST", "/channel-shorts", { session: s, body: { id } })).body.cached).toBe(true);
    const other = { id: "UCbangla000000000000000a" };
    expect((await call(f, "POST", "/channel-shorts", { session: s, body: other })).status).toBe(200);
    const units = f.ytUnits();
    const next = await call(f, "POST", "/channel-shorts", { session: s, body: other });
    expect(next.status).toBe(503);
    expect(next.body.error).toContain("can't count YouTube units");
    expect(f.ytUnits()).toBe(units); // nothing is spent that can't be counted
  });
});

describe("the comments of a video", () => {
  const youtube = (status: number, body: unknown) => {
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async (u: RequestInfo | URL, i?: RequestInit) =>
      String(u).includes("commentThreads") ? new Response(JSON.stringify(body), { status }) : real(u, i),
    );
  };
  const comments = () => call(f, "GET", "/video-comments?id=abcdefghijk", { session: s });
  const one = { items: [{ snippet: { topLevelComment: { snippet: { textDisplay: "hi" } } } }] };
  beforeEach(() => {
    const m = new Map<string, Response>();
    vi.stubGlobal("caches", {
      default: {
        match: async (k: Request) => m.get(k.url)?.clone(),
        put: async (k: Request, r: Response) => void m.set(k.url, r),
      },
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("a hiccup at YouTube is an error, not 'turned off', and the next try gets them", async () => {
    youtube(503, {});
    expect((await comments()).status).toBe(502);
    youtube(200, one);
    const r = await comments();
    expect(r.body.off).toBe(false);
    expect(r.body.items[0].t).toBe("hi");
  });
  it("really turned off: said so, and remembered", async () => {
    youtube(403, { error: { errors: [{ reason: "commentsDisabled" }] } });
    expect((await comments()).body).toEqual({ items: [], off: true });
    youtube(200, one);
    expect((await comments()).body.off).toBe(true);
  });
});
