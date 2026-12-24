import type { Page } from "@playwright/test";
import { makeDataset } from "../fixtures/data";
import { closeTips, expect, gotoStart, menuPage, reload, swipe, test } from "./fixtures";

/** The video on screen finishes (the test player's "ended" event). */
const endVideo = (page: Page) =>
  page.evaluate(() => {
    const yt = (window as unknown as { __yt: { players: { f: HTMLElement; _set(n: number): void }[] } }).__yt;
    yt.players.find((p) => p.f.closest(".yt-slot")?.classList.contains("on"))?._set(0);
  });
const playerState = (page: Page) =>
  page.evaluate(() => {
    const yt = (window as unknown as { __yt: { players: { f: HTMLElement; state: number }[] } }).__yt;
    return yt.players.find((p) => p.f.closest(".yt-slot")?.classList.contains("on"))?.state;
  });
const title = (page: Page) => page.locator("#title").textContent();

async function more(page: Page) {
  await page.locator("#moreBtn").click();
  await expect(page.locator("#moreSheet")).toBeVisible();
}
async function setEnd(page: Page, label: RegExp) {
  await more(page);
  await page.locator("#moreSheet").getByRole("button", { name: label }).click();
  await page.keyboard.press("Escape");
}

test.describe("when a video ends", () => {
  test("it repeats by default; Next goes on to the next video; Stop stops", async ({ app: page }) => {
    await closeTips(page);
    await expect.poll(() => playerState(page)).toBe(1);
    const first = (await title(page)) ?? "";
    await endVideo(page);
    await page.waitForTimeout(400);
    expect(await title(page)).toBe(first); // repeated

    await setEnd(page, /^⏭ Next/);
    await endVideo(page);
    await expect(page.locator("#title")).not.toHaveText(first); // went on by itself

    await setEnd(page, /^⏹ Stop/);
    const second = (await title(page)) ?? "";
    await expect.poll(() => playerState(page)).toBe(1);
    await endVideo(page);
    await expect.poll(() => playerState(page)).toBe(2); // paused at the end
    expect(await title(page)).toBe(second);
  });

  test("the choice is remembered after a reload", async ({ app: page }) => {
    await closeTips(page);
    await setEnd(page, /^⏭ Next/);
    await reload(page);
    await closeTips(page);
    await more(page);
    await expect(page.locator("#moreSheet").getByRole("button", { name: /^⏭ Next/ })).toHaveAttribute("aria-pressed", "true");
  });

  test("Repeat list: at the end of a list it starts again from the first", async ({ app: page }) => {
    await closeTips(page);
    await more(page);
    await page
      .locator("#moreSheet")
      .getByRole("button", { name: /Repeat list/ })
      .click(); // also switches to Next
    await expect(page.locator("#moreSheet").getByRole("button", { name: /^⏭ Next/ })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");

    await page.locator("#searchBtn").click();
    await page.locator("#pageBody").getByLabel("Search your videos, notes and topics").fill("brand");
    await expect(page.locator("#pageBody .scard").first()).toBeVisible();
    const n = await page.locator("#pageBody .scard").count();
    expect(n).toBeGreaterThan(1);
    await page
      .locator("#pageBody")
      .getByRole("button", { name: /Play all/ })
      .click();
    await expect(page.locator("#ctxBar")).toBeVisible();
    const first = (await title(page)) ?? "";
    for (let i = 0; i < n; i++) {
      await endVideo(page); // each end goes on; the last one goes back to the start
      await page.waitForTimeout(350);
    }
    expect(await title(page)).toBe(first);
  });
});

test.describe("playlists", () => {
  test("make a playlist from a video's ⋯ menu, add a second video, put them in order and play it", async ({ app: page }) => {
    await closeTips(page);
    const a = (await title(page)) ?? "";
    await more(page);
    await page
      .locator("#moreSheet")
      .getByRole("button", { name: /Add to a playlist/ })
      .click();
    const dlg = page.locator(".dlg");
    await dlg.getByLabel("Name of a new playlist").fill("Night");
    await dlg.getByRole("button", { name: "＋ Create" }).click();
    await expect(dlg.getByRole("button", { name: /Night/ })).toHaveAttribute("aria-pressed", "true"); // the video is in it
    await dlg.getByRole("button", { name: "Close" }).click();

    await swipe(page, "up");
    await expect(page.locator("#title")).not.toHaveText(a);
    const b = (await title(page)) ?? "";
    await more(page);
    await page
      .locator("#moreSheet")
      .getByRole("button", { name: /Add to a playlist/ })
      .click();
    await page.locator(".dlg").getByRole("button", { name: /Night/ }).click(); // add to the one that exists
    await page.locator(".dlg").getByRole("button", { name: "Close" }).click();

    await page.locator("#menuBtn").click();
    await menuPage(page, "playlists");
    const body = page.locator("#panelBody");
    await body.locator(".pl-open").filter({ hasText: "Night" }).click();
    await expect(body.locator(".topic-vid")).toHaveCount(2);
    await expect(body.locator(".topic-vid").nth(0)).toContainText(a);
    await body
      .getByRole("button", { name: /^Move .* down$/ })
      .first()
      .click(); // a goes after b
    await expect(body.locator(".topic-vid").nth(0)).toContainText(b);

    await body.getByRole("button", { name: /^▶ Play/ }).click();
    await expect(page.locator("#ctxBar")).toBeVisible();
    await expect(page.locator("#title")).toHaveText(b); // plays in the order you made
    await more(page);
    await expect(page.locator("#moreSheet").getByRole("button", { name: /^⏭ Next/ })).toHaveAttribute("aria-pressed", "true"); // a playlist plays one after another
  });

  test("✨ Find more like these suggests library videos and adds them", async ({ app: page }) => {
    await closeTips(page);
    for (let i = 0; i < 20 && !/pricing/i.test((await title(page)) ?? ""); i++) await swipe(page, "up"); // a video with look-alikes in the library
    expect((await title(page)) ?? "").toMatch(/pricing/i);
    await more(page);
    await page
      .locator("#moreSheet")
      .getByRole("button", { name: /Add to a playlist/ })
      .click();
    await page.locator(".dlg").getByLabel("Name of a new playlist").fill("Mix");
    await page.locator(".dlg").getByRole("button", { name: "＋ Create" }).click();
    await page.locator(".dlg").getByRole("button", { name: "Close" }).click();
    await page.locator("#menuBtn").click();
    await menuPage(page, "playlists");
    const body = page.locator("#panelBody");
    await body.locator(".pl-open").filter({ hasText: "Mix" }).click();
    await body.getByRole("button", { name: /Find more like these/ }).click();
    const box = body.locator(".pl-sugg");
    await expect(box).toBeVisible();
    const n = await box.locator(".topic-vid").count();
    expect(n).toBeGreaterThan(0);
    await box.locator(".topic-vid-acts button").first().click(); // one video
    await expect(box.locator(".topic-vid")).toHaveCount(n - 1 || 0);
    await expect(body.locator(".pl-rows .topic-vid")).toHaveCount(2); // the first video plus the one added
  });

  test("Delete asks first and has Undo", async ({ app: page }) => {
    await closeTips(page);
    await page.locator("#menuBtn").click();
    await menuPage(page, "playlists");
    const body = page.locator("#panelBody");
    await body.getByLabel("Name of a new playlist").fill("Temp");
    await body.getByRole("button", { name: "＋ Create" }).click();
    await body.getByRole("button", { name: "Delete", exact: true }).click();
    await page.locator(".dlg").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(body).toContainText("No playlists yet");
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(body.locator(".pl-open").filter({ hasText: "Temp" })).toHaveCount(1);
  });
});

test.describe("sleep mode", () => {
  test("a timer dims the screen, then stops the video and puts the screen back", async ({ app: page }) => {
    await closeTips(page);
    await expect.poll(() => playerState(page)).toBe(1);
    await page.clock.install();
    await more(page);
    await page
      .locator("#moreSheet")
      .getByRole("button", { name: /Sleep timer/ })
      .click();
    const dlg = page.locator(".dlg");
    await expect(dlg).toContainText("Sleep timer");
    await dlg.getByRole("button", { name: "15 min" }).click();
    await dlg.getByRole("button", { name: "Start" }).click();
    const screen = page.locator(".sleep-screen");
    await expect(screen).toBeVisible();
    await expect(screen.locator(".sleep-clock")).not.toBeEmpty();
    await expect(screen.locator(".sleep-left")).toContainText("min");
    expect(await playerState(page)).toBe(1); // the video plays on behind it

    await screen.click({ position: { x: 150, y: 200 } }); // tap: the buttons show
    await expect(screen.getByRole("button", { name: "☀ Wake up" })).toBeVisible();
    await page.clock.fastForward("15:30");
    await expect(page.locator(".sleep-screen")).toHaveCount(0);
    await expect.poll(() => playerState(page)).toBe(2); // stopped
  });

  test("Wake up shows the screen again and Stop ends sleep mode", async ({ app: page }) => {
    await closeTips(page);
    await more(page);
    await page
      .locator("#moreSheet")
      .getByRole("button", { name: /Sleep timer/ })
      .click();
    await page.locator(".dlg").getByRole("button", { name: "Start" }).click();
    const screen = page.locator(".sleep-screen");
    await screen.click({ position: { x: 150, y: 200 } });
    await screen.getByRole("button", { name: "☀ Wake up" }).click();
    await expect(page.locator(".sleep-screen")).toHaveCount(0);
    await expect(page.locator(".sleep-pill")).toBeVisible(); // the timer is still on
    await page.locator(".sleep-pill").click();
    await page.locator(".dlg").getByRole("button", { name: "Stop sleep mode" }).click();
    await expect(page.locator(".sleep-pill")).toHaveCount(0);
  });
});

test.describe("Animated Video References", () => {
  test("✓ / ✗ in the ⋯ menu: ✗ goes on to the next video, Undo and a second tap take it back, answers can be saved", async ({
    app: page,
  }) => {
    // the made-up channels go in the list, and all their videos were judged as brand & marketing
    const ids = makeDataset().videos.map((v) => v.id);
    await page.route("**/data/ref.json", (r) => r.fulfill({ json: { s: ids.join(" "), e: "", r: {} } }));
    await page.addInitScript(() => {
      if (sessionStorage.getItem("seeded")) return; // once: the app saves over it from then on
      sessionStorage.setItem("seeded", "1");
      const s = JSON.parse(localStorage.getItem("ecomgy-reel-feed.v1") ?? "{}");
      s.lists.find((l: { id: string }) => l.id === "animref").ch = ["@alpha", "@ads", "@founder"];
      localStorage.setItem("ecomgy-reel-feed.v1", JSON.stringify(s));
    });
    await gotoStart(page);
    await closeTips(page);
    await page.locator('#chips button[data-list="animref"]').click();
    await expect(page.locator('#chips button[data-ref="1"]')).toHaveText("🏷️ Brand & marketing");
    const title = page.locator("#title");
    const yes = page.getByRole("button", { name: "✓ Belongs" });
    const no = page.getByRole("button", { name: "✗ Doesn’t belong" });
    const answers = () =>
      page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("ecomgy-reel-feed.v1") ?? "{}").refFix ?? {}).join());

    await expect(title).not.toBeEmpty();
    const first = await title.textContent();
    await page.locator("#moreBtn").click();
    await expect(page.locator("#refRow")).toContainText("🎞️ Video References: brand & marketing");
    // on top while you watch the list: both buttons are in view without scrolling
    await expect(no).toBeInViewport({ ratio: 1 });
    await expect(yes).toHaveAttribute("aria-pressed", "false");
    await no.click();
    await expect(page.locator(".toast")).toContainText("✗ Taken out of the list");
    await expect(title).not.toHaveText(first!); // on to the next video
    await expect.poll(answers).toBe("0");
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect.poll(answers).toBe("");

    // ✓ stays on the video, shows as your answer, and a second tap takes it back
    const second = await title.textContent();
    await page.locator("#moreBtn").click();
    await yes.click();
    await expect(page.locator(".toast")).toContainText("✓ Belongs in the list");
    await expect(title).toHaveText(second!);
    await page.locator("#moreBtn").click();
    await expect(yes).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#refRow")).toContainText("your answer");
    await yes.click();
    await expect.poll(answers).toBe("");
    await page.locator("#moreBtn").click();
    await yes.click();
    await expect.poll(answers).toBe("1");

    // Menu → Sorting: the answers as a file
    await menuPage(page, "sorting");
    await expect(page.locator(".sort-answers")).toContainText("you said ✓ to 1 and ✗ to 0");
    const got = page.waitForEvent("download");
    await page.getByRole("button", { name: "⬇ Save my answers as a file" }).click();
    expect((await got).suggestedFilename()).toBe("animated-video-answers.tsv");
  });

  test("the list is there from the start, with its Brand & marketing and region switches", async ({ app: page }) => {
    await closeTips(page);
    const chip = page.locator('#chips button[data-list="animref"]');
    await expect(chip).toHaveText("🎞️ Animated Video References");
    await chip.click();
    const mode = page.locator('#chips button[data-ref="1"]');
    await expect(mode).toHaveText("🏷️ Brand & marketing"); // on until you change it
    await mode.click();
    await expect(page.locator('#chips button[data-ref="1"]')).toHaveText("🏷️ + Business");
    await page.locator('#chips button[data-ref="1"]').click();
    await expect(page.locator('#chips button[data-ref="1"]')).toHaveText("🏷️ All videos");
    const region = page.locator('#chips button[data-region="1"]');
    await expect(region).toHaveText("🌍 All regions");
    await region.click();
    await expect(page.locator('#chips button[data-region="1"]')).toHaveText("🇮🇳 India");
    await page.locator('#chips button[data-region="1"]').click();
    await expect(page.locator('#chips button[data-region="1"]')).toHaveText("🇧🇩 Bangladesh");
    // the format switch: how the channels make their videos
    const format = page.locator('#chips button[data-format="1"]');
    await expect(format).toHaveText("🎞️ All formats");
    await format.click();
    await expect(page.locator('#chips button[data-format="1"]')).toHaveText("✏️ Animated");
    await page.locator('#chips button[data-format="1"]').click();
    await expect(page.locator('#chips button[data-format="1"]')).toHaveText("🗣️ Talking head");
    await page.locator('#chips button[data-format="1"]').click();
    await expect(page.locator('#chips button[data-format="1"]')).toHaveText("🎬 Other");
    await page.locator('#chips button[data-format="1"]').click();
    await expect(page.locator('#chips button[data-format="1"]')).toHaveText("🎞️ All formats");
  });
});
