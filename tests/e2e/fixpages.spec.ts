import type { Page } from "@playwright/test";
import { closeTips, expect, menuPage, reload, test } from "./fixtures";

const IDS = ["1111111111", "2222222222", "3333333333"];

test.beforeEach(async ({ app: page }) => {
  await page.route("**/api/fb/meta**", (r) => {
    const id = /reel\/(\d+)/.exec(new URL(r.request().url()).searchParams.get("url") ?? "")?.[1] ?? "0";
    // the third video's page can't be found
    const pg = id === IDS[2] ? null : { name: "Boost Marketing", path: "/61595841376442" };
    return r.fulfill({
      json: {
        id,
        url: `https://www.facebook.com/reel/${id}/`,
        title: `Reel ${id}`,
        caption: "",
        views: 65000,
        reactions: 1100,
        page: pg,
        embeddable: true,
        cats: ["sales"],
      },
    });
  });
  await page.route("**/api/fb/thumb/**", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("**/api/fb/pagepic**", (r) => r.fulfill({ status: 404, body: "" }));
});

const byNow = (page: Page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("ecomgy-reel-feed.v1") ?? "{}")
      .manual.map((m: { id: string; by: string }) => [m.id, m.by])
      .sort(),
  );

test("videos without a page: one button looks them up, fills the pages in, lists what it can't find; Undo puts it back", async ({
  app: page,
}) => {
  await closeTips(page);
  // three videos added with no page at all
  await page.addInitScript((ids) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const k = "ecomgy-reel-feed.v1";
    const s = JSON.parse(localStorage.getItem(k) ?? "{}");
    s.fbPages = [{ key: "fb:other", name: "Other Page", url: "", ch: "" }];
    s.manual = ids.map((id: string, i: number) => ({
      id,
      url: `https://www.facebook.com/reel/${id}/`,
      t: "",
      note: "",
      by: "",
      cats: ["sales"],
      lists: [],
      lg: "en",
      at: 1700000000 + i,
      v: 0,
      l: 0,
    }));
    s.tipsSeen = true;
    localStorage.setItem(k, JSON.stringify(s));
  }, IDS);
  await reload(page); // written before the app starts: a running page would save over it on its way out
  await closeTips(page);
  await page.locator("#menuBtn").click();
  await menuPage(page, "added");
  const body = page.locator("#panelBody");
  await expect(body).toContainText("3 without a page");
  await body.getByRole("button", { name: /without a page/ }).click();
  const dlg = page.locator(".dlg");
  await dlg.getByRole("button", { name: "Look up 3 videos" }).click();
  await expect(dlg).toContainText("Done: 2 filled in, 1 still without a page");
  // the one it couldn't find can be given a page you already have
  await dlg.getByLabel(/^Page for/).selectOption("fb:other");
  await dlg.getByRole("button", { name: "Close" }).click();
  await expect
    .poll(() => byNow(page))
    .toEqual([
      ["1111111111", expect.stringMatching(/^fb:/)],
      ["2222222222", expect.stringMatching(/^fb:/)],
      ["3333333333", "fb:other"],
    ]);
  await page.getByText("Pages filled in on 3 videos").locator("..").getByRole("button", { name: "Undo" }).click();
  await expect
    .poll(() => byNow(page))
    .toEqual([
      ["1111111111", ""],
      ["2222222222", ""],
      ["3333333333", ""],
    ]);
});

test("with more than 10 videos it looks up 10 per press", async ({ app: page }) => {
  await closeTips(page);
  const many = Array.from({ length: 12 }, (_, i) => `${4000000000 + i}`);
  await page.addInitScript((ids) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const k = "ecomgy-reel-feed.v1";
    const s = JSON.parse(localStorage.getItem(k) ?? "{}");
    s.manual = ids.map((id: string, i: number) => ({
      id,
      url: `https://www.facebook.com/reel/${id}/`,
      t: "",
      note: "",
      by: "",
      cats: ["sales"],
      lists: [],
      lg: "en",
      at: 1700000000 + i,
      v: 0,
      l: 0,
    }));
    s.tipsSeen = true;
    localStorage.setItem(k, JSON.stringify(s));
  }, many);
  await reload(page); // written before the app starts: a running page would save over it on its way out
  await closeTips(page);
  await page.locator("#menuBtn").click();
  await menuPage(page, "added");
  await page
    .locator("#panelBody")
    .getByRole("button", { name: /without a page/ })
    .click();
  const dlg = page.locator(".dlg");
  await dlg.getByRole("button", { name: "Look up the first 10" }).click();
  await expect(dlg).toContainText("Done: 10 filled in, 2 still without a page");
  await dlg.getByRole("button", { name: "Look up the next 2" }).click();
  await expect(dlg).toContainText("Done: 12 filled in");
});
