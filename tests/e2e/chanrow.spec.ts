import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { closeTips, expect, gotoStart, test } from "./fixtures";

/** Home, ordered by Most viewed (a plain order, so the first channel is known). */
async function openHome(page: Page) {
  await closeTips(page);
  await page.evaluate(() => localStorage.setItem("rf.openOn", "home"));
  await gotoStart(page);
  await expect(page.locator("#home")).toBeVisible();
  await page.locator("#sortChip").click();
  await page.locator("#sortMenu").getByRole("button", { name: "Most viewed" }).click();
  await expect(page.locator("#sortLabel")).toHaveText("Most viewed");
  await expect(page.locator("#homeLong .home-long-card").first()).toBeVisible(); // (the row is drawn again when these arrive)
  await expect(page.locator("#homeChans .hc").nth(1)).toBeVisible();
}
const makers = (page: Page) => page.locator("#homeRow .home-short .mk-name").allTextContents();
const names = (page: Page) => page.locator("#homeChans .hc .hc-name").allTextContents();

test.describe("Home's channel row", () => {
  test("lists the channels in the order of the videos, above the Shorts", async ({ app: page }) => {
    await openHome(page);
    const first = (await makers(page))[0];
    await expect.poll(async () => (await names(page)).slice(0, 2)).toEqual(["All", first]);
    expect(await names(page)).not.toContain("Removed Channel");
    const box = await page.locator("#homeChans").boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual((await page.locator("#homeRow").boundingBox())!.y);
  });

  test("tapping channels keeps only their videos and the other filters; All brings the rest back", async ({ app: page }) => {
    await openHome(page);
    const row = page.locator("#homeChans");
    const all = (await names(page)).length;
    const first = row.locator(".hc").nth(1);
    const name = (await first.locator(".hc-name").textContent())!;
    await first.click();
    await expect(first).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => [...new Set(await makers(page))]).toEqual([name]);
    await expect(page.locator("#sortLabel")).toHaveText("Most viewed");
    expect((await names(page)).length).toBe(all); // the others can still be picked
    for (const t of await page.locator("#homeLong .home-long-card").allTextContents()) expect(t).toContain(name);

    // a second one adds up
    const second = row.locator(".hc").nth(2);
    const name2 = (await second.locator(".hc-name").textContent())!;
    await second.click();
    await expect.poll(async () => [...new Set(await makers(page))].sort()).toEqual([name, name2].sort());

    // the chips on top say so, and take one off
    await page
      .locator("#chips")
      .getByRole("button", { name: `Only ${name2}. Remove` })
      .click();
    await expect.poll(async () => [...new Set(await makers(page))]).toEqual([name]);
    await row.getByRole("button", { name: "All channels" }).click();
    await expect.poll(async () => new Set(await makers(page)).size).toBeGreaterThan(2);
  });

  test("with a channel picked, a tapped Short is followed by that channel's Shorts only", async ({ app: page }) => {
    await openHome(page);
    const first = page.locator("#homeChans .hc").nth(1);
    const name = (await first.locator(".hc-name").textContent())!;
    await first.click();
    await expect.poll(async () => [...new Set(await makers(page))]).toEqual([name]);
    const titles = await page.locator("#homeRow .home-short-t").allTextContents();
    await page.locator("#homeRow .home-short").first().click();
    await expect(page.locator("#title")).toHaveText(titles[0]);
    await page.keyboard.press("ArrowDown");
    await expect(page.locator("#title")).toHaveText(titles[1]);
  });

  test("Filters: Reset all also takes the picked channel off", async ({ app: page }) => {
    await openHome(page);
    await page.locator("#homeChans .hc").nth(1).click();
    await expect(page.locator("#filtBtn")).toHaveAttribute("aria-label", "Filters, 1 on");
    await page.locator("#filtBtn").click();
    await page.getByRole("button", { name: "Reset all" }).click();
    await page.getByRole("button", { name: /^Show \d/ }).click();
    await expect(page.locator("#homeChans").getByRole("button", { name: "All channels" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#filtBtn")).toHaveAttribute("aria-label", "Filters");
  });

  test("passes the WCAG check", async ({ app: page }) => {
    await openHome(page);
    await page.locator("#homeChans .hc").nth(1).click();
    const r = await new AxeBuilder({ page })
      .include("#homeChans")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });
});
