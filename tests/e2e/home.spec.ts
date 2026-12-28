import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { asFile, makeDataset } from "../fixtures/data";
import { closeTips, expect, gotoStart, test } from "./fixtures";

const playing = (page: Page) =>
  page.evaluate(() => {
    const yt = (window as unknown as { __yt: { players: { state: number }[] } }).__yt;
    return yt.players.some((p) => p.state === 1);
  });

/** Opens the app on Home (the default choice; the fixtures open the feed so the other tests stay about the feed). */
async function openHome(page: Page) {
  await page.evaluate(() => localStorage.setItem("rf.openOn", "home"));
  await gotoStart(page); // (a reload would stay on the Short's own address, /v/…, which opens the feed)
  await expect(page.locator("#home")).toBeVisible();
}

test.describe("Home", () => {
  test("each Short on Home says who made it (picture and name) and when it came out, beside its views", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    await expect(page.locator("#homeRow .home-short-m").first()).toHaveText(/ views · (just now|\d+(m|h|d|mo|y) ago)$/);
    const maker = page.locator("#homeRow .home-short-ch").first();
    await expect(maker.locator(".mk-face")).toBeVisible();
    await expect(maker.locator(".mk-name")).not.toBeEmpty();
  });

  test("a Short that finishes loading behind Home stays paused (it used to start playing there)", async ({ app: page }) => {
    await closeTips(page);
    await expect.poll(() => playing(page)).toBe(true); // the feed is playing
    await page.locator("#homeBtn").click();
    await expect(page.locator("#home")).toBeVisible();
    await expect.poll(() => playing(page)).toBe(false);
    // the feed's player reports that it started (a slow load finishing after you left the feed)
    await page.evaluate(() => {
      const yt = (window as unknown as { __yt: { players: { f: HTMLElement; _set: (s: number) => void }[] } }).__yt;
      const p = yt.players.find((x) => x.f.closest(".yt-slot")?.classList.contains("on"))!;
      p._set(1);
    });
    await expect.poll(() => playing(page)).toBe(false);
  });

  test("opens with a Shorts row, the long videos and the bottom bar; nothing plays", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    await expect(page.locator("#homeRow .home-short").first()).toBeVisible();
    await expect(page.locator("#homeLong .home-long-card").first()).toBeVisible();
    await expect(page.locator("#homeLong .hl-dur").first()).toHaveText(/^(\d+:)?\d+:\d\d$/); // a length on each long video
    const bar = page.locator("#tabbar");
    await expect(bar).toBeVisible();
    for (const name of ["Home", "Shorts", "Search", "Menu"]) await expect(bar.getByRole("button", { name })).toBeVisible();
    expect(await playing(page)).toBe(false);
    await expect(page).toHaveURL(/\/home$/);
  });

  test("the Shorts row keeps growing as you scroll it sideways (24 first, then more)", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    const cards = page.locator("#homeRow .home-short");
    await expect(cards.first()).toBeVisible();
    // the fixtures have 30 Shorts; Most viewed shows them all, 24 at first
    await page.locator("#sortChip").click();
    await page.locator("#sortMenu").getByRole("button", { name: "Most viewed" }).click();
    await expect(page.locator("#sortLabel")).toHaveText("Most viewed");
    await expect(cards).toHaveCount(24);
    await page.locator("#homeRow").evaluate((r) => r.scrollTo({ left: r.scrollWidth }));
    await expect(cards).toHaveCount(30);
    const ids = await cards.evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).getAttribute("href")));
    expect(new Set(ids).size).toBe(ids.length); // no card twice
  });

  test("tapping a Short plays it in the feed; ⌂ comes back to Home, and so does Back", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    const first = page.locator("#homeRow .home-short").first();
    const title = (await first.locator(".home-short-t").textContent()) ?? "";
    await first.click();
    await expect(page.locator("#home")).toBeHidden();
    await expect(page.locator("#title")).toHaveText(title);
    await expect.poll(() => playing(page)).toBe(true);

    await page.locator("#homeBtn").click();
    await expect(page.locator("#home")).toBeVisible();
    await expect.poll(() => playing(page)).toBe(false);

    await page.locator("#tabbar").getByRole("button", { name: "Shorts" }).click();
    await expect(page.locator("#home")).toBeHidden();
    await expect.poll(() => playing(page)).toBe(true); // the feed carries on

    await page.goBack();
    await expect(page.locator("#home")).toBeVisible();
    expect(await playing(page)).toBe(false);
  });

  test("the Shorts tab starts the feed when it hasn't started yet", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    await page.locator("#tabbar").getByRole("button", { name: "Shorts" }).click();
    await expect(page.locator("#home")).toBeHidden();
    await expect(page.locator("#title")).not.toBeEmpty();
    await expect.poll(() => playing(page)).toBe(true);
  });

  test("a filter narrows both the Shorts row and the long videos", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    const shorts = () => page.locator("#homeRow .home-short").count();
    const longs = () => page.locator("#homeLong .home-long-card").count();
    const [s0, l0] = [await shorts(), await longs()];
    expect(s0).toBeGreaterThan(0);
    expect(l0).toBeGreaterThan(0);
    const chip = page.locator("#chips button[aria-pressed='false']").first();
    await chip.click();
    await expect(page.locator("#chips button[aria-pressed='true']").first()).toBeVisible();
    await expect.poll(async () => (await shorts()) <= s0 && (await longs()) <= l0).toBe(true);
    await expect(page.locator("#home")).toBeVisible(); // still on Home: nothing started playing
    expect(await playing(page)).toBe(false);
  });

  test("phone: the quick-filter chips get a line of their own; what's switched on comes first", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    const chips = page.locator("#chips");
    const vw = page.viewportSize()!.width;
    expect((await chips.boundingBox())!.width).toBeGreaterThan(vw * 0.8); // never squeezed beside the buttons
    await expect(chips.getByRole("button", { name: "All categories", exact: true })).toHaveCount(0); // nothing to clear yet
    await chips.locator("button[data-group][aria-pressed='false']").last().click();
    await expect(chips.locator("button").first()).toHaveAttribute("aria-pressed", "true");
    await expect(chips.getByRole("button", { name: "All categories", exact: true })).toBeVisible();
    // source + size: one chip on Home too, that opens them
    await page.locator("#mixChip").click();
    await expect(page.locator("#mix").getByRole("button", { name: "Facebook", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("the For You / Trending / Most viewed… tabs and the views filter are on Home too, and change what it shows", async ({
    app: page,
  }) => {
    await closeTips(page);
    await openHome(page);
    // phones: the order is one chip ("For You ▾") that opens a short list
    await expect(page.locator("#sortChip")).toBeVisible();
    await page.locator("#sortChip").click();
    await page.locator("#sortMenu").getByRole("button", { name: "Most viewed" }).click();
    await expect(page.locator("#sortLabel")).toHaveText("Most viewed");
    await expect(page.locator("#home")).toBeVisible();
    const views = async () =>
      page.locator("#homeLong .hl-meta").evaluateAll((els) =>
        els.map((e) => {
          const m = /([\d.]+)([KM]?) views/.exec(e.textContent ?? "");
          return m ? Number(m[1]) * (m[2] === "M" ? 1e6 : m[2] === "K" ? 1e3 : 1) : 0;
        }),
      );
    const v = await views();
    expect(v.length).toBeGreaterThan(1);
    expect([...v].sort((a, b) => b - a)).toEqual(v); // most viewed first
    await page.locator("#filtBtn").click(); // the Filters sheet (views, time, language) opens from Home as well
    await expect(page.locator(".dlg")).toContainText("views");
  });

  test("Growing takes Trending's place once there is enough history, and says how much each video grew", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    const tab = page.locator('#tabs [data-tab="trending"]');
    await expect(tab).toHaveText("Trending");
    for (const f of ["shorts", "starter", "long"])
      await page.route(`**/data/${f}.json`, async (r) => {
        const file = asFile(makeDataset());
        const len = f === "long" ? 600 : 0;
        const id = (i: number, x: unknown) => (len ? `longvid${String(i).padStart(4, "0")}` : x);
        const videos = file.videos.map((v, i) => [
          id(i, v[0]),
          ...v.slice(1, 14),
          len,
          "",
          ...(i % 9 === 4 ? [[420_000 - i * 1000, 3, 5.2, 7 - i / 10]] : []),
        ]);
        await r.fulfill({ json: { ...file, grow: 1, videos } });
      });
    await page.evaluate(() => indexedDB.deleteDatabase("ecomgy-reel-feed"));
    await page.reload();
    await expect(tab).toHaveText("Growing");
    await page.locator("#sortChip").click();
    await page.locator("#sortMenu").getByRole("button", { name: "Growing" }).click();
    await expect(page.locator("#sortLabel")).toHaveText("Growing");
    await expect(page.locator("#homeRow .home-short").first()).toContainText("in 3 days · 5.2× its usual");
    await expect(page.locator("#homeLong .hl-meta").first()).toContainText("in 3 days · 5.2× its usual");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("Search and Menu in the bottom bar open their pages over Home; Back returns", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    await page.locator("#tabbar").getByRole("button", { name: "Search" }).click();
    await expect(page.locator("#page")).toBeVisible();
    await page.goBack(); // Back closes the Search page and lands on Home, not on the feed
    await expect(page.locator("#page")).toBeHidden();
    await expect(page.locator("#home")).toBeVisible();
    await page.locator("#tabbar").getByRole("button", { name: "Menu" }).click();
    await expect(page.locator("#panel")).toBeVisible();
  });

  test("Home passes the WCAG check", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    await expect(page.locator("#homeLong .home-long-card").first()).toBeVisible();
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude("#players").analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  test("scrolling Home with the mouse wheel or the arrow keys stays on Home", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    await page.mouse.move(400, 400);
    await page.mouse.wheel(0, 400);
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(700);
    await expect(page.locator("#home")).toBeVisible();
    expect(await playing(page)).toBe(false);
  });
  test("pulling down at the top refreshes Home (no Refresh button on phones)", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    await expect(page.locator("#homeRefresh")).toBeHidden(); // phones refresh by pulling down
    // a pull: finger down 160px from the top of the list
    await page.evaluate(() => {
      const el = document.getElementById("homeScroll") as HTMLElement;
      const t = (y: number) => new Touch({ identifier: 1, target: el, clientX: 100, clientY: y });
      const fire = (type: string, y: number) =>
        el.dispatchEvent(
          new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === "touchend" ? [] : [t(y)], changedTouches: [t(y)] }),
        );
      fire("touchstart", 200);
      fire("touchmove", 280);
      fire("touchmove", 380);
      fire("touchend", 380);
    });
    await expect(page.locator(".toast")).toContainText("Fresh feed");
    await expect(page.locator("#home")).toBeVisible();
  });

  test("a link to one Short opens the feed, not Home", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    const id = await page
      .locator("#homeRow .home-short")
      .first()
      .evaluate((b) => (b.querySelector("img")?.getAttribute("src") ?? "").match(/vi\/([^/]+)\//)?.[1] ?? "");
    expect(id).not.toBe("");
    await page.goto(`/v/${id}`);
    await expect(page.locator("#home")).toBeHidden();
    await expect(page.locator("#title")).not.toBeEmpty();
  });
});

test.describe("Home: search at the end of the tabs row (phones)", () => {
  test("the 🔍 is on the tabs row, opens Search, and no bar takes extra height", async ({ app: page }) => {
    await closeTips(page);
    await page.evaluate(() => localStorage.setItem("rf.openOn", "home"));
    await gotoStart(page);
    await expect(page.locator("#searchBar")).toBeHidden();
    const icon = page.locator(".row1 #searchBtn");
    await expect(icon).toBeVisible();
    await icon.click();
    await expect(page.locator("#page")).toBeVisible();
    await expect(page.locator("#pageBody").getByLabel("Search your videos, notes and topics")).toBeFocused();
  });

  test("⇅ flips the Shorts row for Newest and for Most viewed (and back)", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    const row = () =>
      page.locator("#homeRow > *").evaluateAll((els) => els.slice(0, 6).map((e) => e.getAttribute("aria-label") || e.textContent || ""));
    for (const tab of ["Newest", "Most viewed"]) {
      await page.locator("#sortChip").click();
      await page.locator("#sortMenu").getByRole("button", { name: tab }).click();
      await expect(page.locator("#homeRev")).toBeVisible();
      await expect.poll(async () => (await row()).length).toBeGreaterThan(1);
      const usual = await row();
      await page.locator("#homeRev").click();
      await expect.poll(async () => (await row()).join("|")).not.toBe(usual.join("|")); // the row really changed
      await page.locator("#homeRev").click(); // and back
      await expect.poll(async () => (await row()).join("|")).toBe(usual.join("|"));
    }
  });

  test("Skip ahead jumps the Shorts row over 25, 50 or 100 Shorts, and the numbers can be changed", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    const row = page.locator("#homeRow");
    await expect(row.locator(".home-short").first()).toBeVisible();
    await page.locator("#homeSkipBtn").click();
    const bar = page.locator("#homeSkipBar");
    await expect(bar.getByRole("button", { name: "+25" })).toBeVisible();
    await expect(bar.getByRole("button", { name: "+50" })).toBeVisible();
    await expect(bar.getByRole("button", { name: "+100" })).toBeVisible();
    await bar.getByRole("button", { name: "+25" }).click();
    await expect(page.locator("#toast")).toContainText(/Skipped 25|end of the row/);
    const forward = await row.evaluate((r) => r.scrollLeft);
    expect(forward).toBeGreaterThan(0);
    await bar.getByRole("button", { name: "−25" }).click(); // and back the other way
    await expect.poll(() => row.evaluate((r) => r.scrollLeft)).toBeLessThan(forward);
    await bar.getByRole("button", { name: "−100" }).click(); // further back than the start: stops at the start
    await expect(page.locator("#toast")).toContainText("Back at the start");
    expect(await row.evaluate((r) => r.scrollLeft)).toBeLessThan(5);
    // change the first number to 7
    await bar.getByRole("button", { name: "✎ Edit" }).click();
    await bar.getByLabel("Skip button 1: how many Shorts").fill("7");
    await bar.getByLabel("Skip button 1: how many Shorts").press("Enter");
    await expect(bar.getByRole("button", { name: "+7", exact: true })).toBeVisible();
    await page.reload();
    await page.locator("#homeSkipBtn").click();
    await expect(page.locator("#homeSkipBar").getByRole("button", { name: "+7", exact: true })).toBeVisible(); // kept on this device
  });

  test("Breakouts: ▦ By channel puts each channel's Shorts in a block with its name, and only on Breakouts", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    const group = page.locator("#homeGroup");
    await expect(group).toBeHidden(); // For You has no such button
    await page.locator("#sortChip").click();
    await page.locator("#sortMenu").getByRole("button", { name: "Breakouts" }).click();
    await expect(group).toBeVisible();
    await expect(page.locator("#homeRow .home-sep")).toHaveCount(0); // off by default
    await group.click();
    await expect(group).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#homeRow .home-sep").first()).toContainText("·");
    await group.click(); // and back to the usual mix
    await expect(page.locator("#homeRow .home-sep")).toHaveCount(0);
  });

  test("Breakouts: ⇅ cycles breakout score, most views and fewest views", async ({ app: page }) => {
    await closeTips(page);
    await openHome(page);
    await page.locator("#sortChip").click();
    await page.locator("#sortMenu").getByRole("button", { name: "Breakouts" }).click();
    const rev = page.locator("#homeRev");
    await expect(rev).toBeVisible();
    await expect(rev).toHaveText(/Breakout score/);
    await rev.click();
    await expect(rev).toHaveText(/Most views first/);
    await rev.click();
    await expect(rev).toHaveText(/Fewest views first/);
    await rev.click();
    await expect(rev).toHaveText(/Breakout score/);
  });
});
