import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

/**
 * The refresh scripts (scripts/fetch.ts, fetchlong.ts) run for real, in a copy of the project's folder,
 * against a pretend YouTube that fails at a chosen moment (tests/fixtures/youtube.mjs). No network, no key.
 */
const REPO = resolve(__dirname, "../..");
let dir = "";
const dirs: string[] = [];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "freed-refresh-"));
  dirs.push(dir);
  for (const x of ["scripts", "src", "days", "package.json", "ai-cats.json"])
    if (existsSync(join(REPO, x))) cpSync(join(REPO, x), join(dir, x), { recursive: true });
  const ch = (l: string) => ({ name: l.toUpperCase(), handle: `@${l}`, id: `UC${l.repeat(22)}`, cats: ["ads"] });
  writeFileSync(join(dir, "channels.json"), JSON.stringify([ch("a"), ch("b")]));
});
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

type Mode = "ok" | "shortsfail" | "lag" | "digfail" | "quota";
/** Runs one script; resolves to its exit code. */
const run = (script: "fetch" | "fetchlong", MODE: Mode, fresh = false) =>
  new Promise<number>((done) => {
    execFile(
      process.execPath,
      [
        join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--import",
        pathToFileURL(join(REPO, "tests/fixtures/youtube.mjs")).href,
        `scripts/${script}.ts`,
      ],
      { cwd: dir, env: { ...process.env, YOUTUBE_API_KEY: "fake", MODE, NEW: fresh ? "1" : "0" } },
      (e) => done(e ? Number(e.code) || 1 : 0),
    );
  });
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf8"));
const hasNew = (h: string) => read("data/cache.json").channels[h].known.some((x: string) => x.endsWith("99"));
const longOf = (h: string) => read("data/long-cache.json").channels[h].known.length;

describe("refreshing from YouTube when YouTube has a bad moment", () => {
  it("a new Short whose channel couldn't be read is picked up by the next refresh, not days later", async () => {
    expect(await run("fetch", "ok")).toBe(0);
    expect(await run("fetch", "shortsfail", true)).toBe(1);
    expect(hasNew("@a")).toBe(false);
    expect(await run("fetch", "ok", true)).toBe(0);
    expect(hasNew("@a")).toBe(true);
    expect(hasNew("@b")).toBe(true);
  }, 60_000);

  it("a Short that the channel's list shows a little later is picked up too, and the list isn't read for ever", async () => {
    await run("fetch", "ok");
    await run("fetch", "lag", true); // the free feed has it, the Shorts list doesn't yet
    expect(hasNew("@a")).toBe(false);
    await run("fetch", "ok", true);
    expect(hasNew("@a")).toBe(true);
    expect(read("data/cache.json").channels["@a"].again).toBeUndefined();
  }, 60_000);

  it("the view counts of the last look are kept, for Shorts and long videos (Growing is worked out from them)", async () => {
    const caches = ["data/cache.json", "data/long-cache.json"];
    await run("fetch", "ok");
    await run("fetchlong", "ok");
    // a day later
    for (const f of caches) {
      const c = read(f);
      for (const v of Object.values(c.videos) as { s: number; v: number }[]) Object.assign(v, { s: v.s - 86400, v: 40 });
      writeFileSync(join(dir, f), JSON.stringify(c));
    }
    await run("fetch", "ok");
    await run("fetchlong", "ok");
    for (const f of caches)
      for (const v of Object.values(read(f).videos) as { v: number; g: number[][] }[]) {
        expect(v.v).toBe(100);
        expect(v.g.map((x) => x[1])).toEqual([40]);
      }
    expect(read("public/data/shorts.json").grow).toBe(0); // history has only just begun: the app shows Trending
    // later: a week of history, and videos that jumped (the pretend YouTube always answers 100 views, so shrink the past)
    for (const f of caches) {
      const c = read(f);
      c.grow = { since: 0, on: true };
      for (const v of Object.values(c.videos) as { s: number; v: number }[]) Object.assign(v, { s: v.s - 86400, v: -5000, g: undefined });
      writeFileSync(join(dir, f), JSON.stringify(c));
    }
    await run("fetch", "ok");
    await run("fetchlong", "ok");
    for (const f of ["shorts", "long", "starter"]) {
      const d = read(`public/data/${f}.json`);
      expect(d.grow).toBe(1);
      expect(d.videos[0][16][0]).toBe(5100);
    }
  }, 60_000);

  it("older long videos: a page that fails loses nothing of the pages read before it", async () => {
    await run("fetch", "ok");
    await run("fetchlong", "digfail");
    expect(longOf("@a")).toBe(10); // pages 1 and 2
    expect(await run("fetchlong", "ok")).toBe(0);
    expect(longOf("@a")).toBe(20);
    expect(longOf("@b")).toBe(20);
  }, 60_000);

  it("the day's allowance is used up: the long videos we already have are still published", async () => {
    await run("fetch", "ok");
    await run("fetchlong", "ok");
    const before = read("public/data/long.json").videos.length;
    expect(before).toBeGreaterThan(0);
    // the next publish starts from a clean copy of the code: only the cache is kept
    rmSync(join(dir, "public"), { recursive: true });
    const cache = read("data/long-cache.json");
    for (const c of Object.values(cache.channels) as { checkedAt: number }[]) c.checkedAt = 0;
    writeFileSync(join(dir, "data/long-cache.json"), JSON.stringify(cache));
    expect(await run("fetchlong", "quota")).toBe(0);
    expect(read("public/data/long.json").videos.length).toBe(before);
  }, 60_000);
});
