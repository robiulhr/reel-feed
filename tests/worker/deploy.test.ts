import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** The rules in .github/workflows/deploy.yml that decide what goes live, tried out on every kind of run. */
const yml = readFileSync(resolve(__dirname, "../../.github/workflows/deploy.yml"), "utf8");
/** The `if:` of a job, as a function (these expressions read the same in JavaScript). */
const rule = (job: string) => {
  const text = yml.split(new RegExp(`^ {2}${job}:$`, "m"))[1]?.match(/^ {4}if: (.+)$/m)?.[1];
  if (!text) throw new Error(`No rule for ${job}`);
  return new Function("github", "needs", "startsWith", "always", `return ${text}`) as (...a: unknown[]) => boolean;
};
type Result = "success" | "failure" | "skipped";
/** What happens to a run: were the tests run, and did it publish? */
function outcome(event: string, message: string, testedBefore: boolean, testResult: Result = "success") {
  const github = { event_name: event, event: { head_commit: { message } } };
  const startsWith = (a: string, b: string) => a.startsWith(b);
  const gate = { result: "success", outputs: { tested: testedBefore ? "true" : "" } };
  const tests = !!rule("test")(github, { gate }, startsWith, () => true);
  const publishes = !!rule("build")(github, { gate, test: { result: tests ? testResult : "skipped" } }, startsWith, () => true);
  return { tests, publishes };
}
const APP = "Channels (from app): add @x";

describe("what goes live", () => {
  it("a code change is tested, and published only when it passes", () => {
    expect(outcome("push", "New button", false)).toEqual({ tests: true, publishes: true });
    expect(outcome("push", "New button", false, "failure")).toEqual({ tests: true, publishes: false });
  });
  it("a refresh or a channel edit skips the tests only when this very code passed them before", () => {
    for (const [event, message] of [
      ["schedule", ""],
      ["workflow_dispatch", ""],
      ["push", APP],
    ]) {
      expect(outcome(event, message, true)).toEqual({ tests: false, publishes: true });
      expect(outcome(event, message, false)).toEqual({ tests: true, publishes: true });
      // what happened on 24 Dec 2026: a failed push, then a channel added from the app published it anyway
      expect(outcome(event, message, false, "failure")).toEqual({ tests: true, publishes: false });
    }
  });
  it("the sync server's tests run before it is published", () => {
    const server = readFileSync(resolve(__dirname, "../../.github/workflows/worker.yml"), "utf8");
    expect(server.indexOf("vitest run --project worker")).toBeGreaterThan(0);
    expect(server.indexOf("vitest run --project worker")).toBeLessThan(server.indexOf("wrangler deploy"));
  });
  it("library updates are tested, never published", () => {
    expect(outcome("pull_request", "", false)).toEqual({ tests: true, publishes: false });
  });
  it("the code's fingerprint leaves out only the channel list, and the note is saved after every test step", () => {
    expect(yml).toContain("git ls-files -s -- . ':!channels.json'");
    const test = yml.split(/^ {2}test:$/m)[1].split(/^ {2}build:$/m)[0];
    expect(test.indexOf("actions/cache/save")).toBeGreaterThan(test.indexOf("npm run test:e2e"));
  });
});
