import type { Page } from "@playwright/test";
import { closeTips, expect, menuPage, test } from "./fixtures";

// The smallest phone we support. Rows of buttons must stay one row here: no button dropping to a half-empty
// second line, no button text broken over two lines, nothing cut off at the right edge.
test.use({ viewport: { width: 320, height: 640 } });

/** What's wrong with the rows matching `sel` (empty = all fine). Label spans and search boxes are left out. */
function rowProblems(page: Page, sel: string, scrolls = false) {
  return page.evaluate(
    ([sel, scrolls]) => {
      const out: string[] = [];
      for (const row of document.querySelectorAll<HTMLElement>(sel as string)) {
        if (!row.offsetParent) continue;
        const kids = [...row.children].filter(
          (k): k is HTMLElement => k instanceof HTMLElement && k.offsetParent !== null && /^(BUTTON|A|SELECT)$/.test(k.tagName),
        );
        const name = (k: Element) => (k.textContent ?? "").trim().slice(0, 30);
        const tops = new Set(kids.map((k) => Math.round(k.getBoundingClientRect().top)));
        if (tops.size > 1) out.push(`${sel}: ${tops.size} rows (${kids.map(name).join(" | ")})`);
        for (const k of kids) {
          const r = k.getBoundingClientRect();
          const lh = Number.parseFloat(getComputedStyle(k).lineHeight) || Number.parseFloat(getComputedStyle(k).fontSize) * 1.3;
          const range = document.createRange();
          range.selectNodeContents(k);
          const lines = new Set([...range.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.top / 4)));
          if (lines.size > 1 && r.height > lh * 1.6) out.push(`${sel}: "${name(k)}" is on two lines`);
          if (!scrolls && r.right > innerWidth + 1) out.push(`${sel}: "${name(k)}" is cut off at the right edge`);
        }
      }
      return out;
    },
    [sel, scrolls] as const,
  );
}

test.describe("small phone: rows of buttons stay one row", () => {
  test("⋯ sheet: Speed and When it ends", async ({ app: page }) => {
    await closeTips(page);
    await page.locator("#moreBtn").click();
    await expect(page.locator("#moreSheet")).toBeVisible();
    // (✓ / ✗ is only there on the Animated Video References channels)
    await page.evaluate(() => {
      document.getElementById("refRow")!.hidden = false;
    });
    expect(await rowProblems(page, "#moreSheet .speed-row")).toEqual([]);
  });

  test("Filters: Time, Views and Language slide sideways; the Show button is one line", async ({ app: page }) => {
    await closeTips(page);
    await page.locator("#filtBtn").click();
    const views = page.getByRole("group", { name: "Views" });
    await expect(views).toBeVisible();
    expect(await rowProblems(page, ".filt-seg:not(.filt-lists)", true)).toEqual([]);
    await expect(views).toHaveClass(/\bmore\b/); // more choices to the right: the faded edge shows it
    const show = page.getByRole("button", { name: /^Show \d+ videos$/ });
    await expect(show).toBeVisible();
    expect(await rowProblems(page, ".dlg-actions")).toEqual([]);
    const box = await show.boundingBox();
    expect(box!.height).toBeLessThan(48); // one line of text
  });

  test("Channels & pages: the controls and each channel's buttons", async ({ app: page }) => {
    await closeTips(page);
    await menuPage(page, "channels");
    await expect(page.locator(".ch-item").first()).toBeVisible();
    expect(await rowProblems(page, ".ch-controls")).toEqual([]);
    expect(await rowProblems(page, ".ch-item .ch-nav")).toEqual([]);
    expect(await rowProblems(page, ".ch-item .ch-actions")).toEqual([]);
  });
});
