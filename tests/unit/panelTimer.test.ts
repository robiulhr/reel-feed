import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("extension side panel", () => {
  it("starts its 30-second refresh timer once, not inside an event listener (each tab event added another timer and froze the buttons)", () => {
    const src = readFileSync("extension/panel.js", "utf8").replace(/\r\n/g, "\n");
    const lines = src.split("\n");
    const at = lines.flatMap((l, i) => (l.includes("setInterval(") ? [i] : []));
    expect(at.length).toBe(1);
    expect(lines[at[0]].startsWith("setInterval(")).toBe(true); // top level: no indent, not inside a callback
  });
});
