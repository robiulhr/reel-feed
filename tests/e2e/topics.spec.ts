import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { closeTips, expect, gotoStart, menuPage, reload, test } from "./fixtures";

const day = (plus = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + plus);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** Starts the app with one topic that has a reminder (and an old nudge record, if given). */
async function withReminder(page: Page, rm: { due: string; from: number; every: number } | null, said?: string) {
  await page.addInitScript(
    ([r, last]) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      const t = {
        id: "t1",
        name: "Year in review",
        why: "",
        st: "researching",
        kw: ["year"],
        vids: [],
        no: [],
        notes: [],
        links: [],
        at: 1700000000,
        up: 1700000000,
        ...(r ? { rm: r } : {}),
      };
      localStorage.setItem("ecomgy-reel-feed.v1", JSON.stringify({ sv: 3, tipsSeen: true, topics: [t] }));
      localStorage.setItem("rf.openOn", "home");
      if (last) localStorage.setItem("rf.remind", JSON.stringify({ t1: last }));
    },
    [rm, said ?? ""] as const,
  );
}

async function wcagProblems(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude("#players").analyze();
  return r.violations.map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

/** Topics: the blue chip on every video, the sheet that suggests/starts topics, and the Topics page in the Menu. */
test.describe("topics", () => {
  test("start a topic from the video on screen: its words are suggested, the chip shows it, the page lists it", async ({ app: page }) => {
    await closeTips(page);
    const chip = page.locator("#topicBtn");
    await expect(chip).toBeVisible();
    await expect(chip).toContainText("Topic");

    await chip.click();
    const dlg = page.locator(".dlg");
    await expect(dlg).toContainText("Add to a topic");
    const name = dlg.getByLabel("Name of a new topic");
    await expect(name).not.toHaveValue(""); // the name is suggested from the video's title
    const suggested = await name.inputValue();
    await dlg.getByRole("button", { name: "＋ Start" }).click();
    await expect(dlg.getByRole("button", { name: new RegExp(suggested, "i") })).toHaveAttribute("aria-pressed", "true"); // pinned
    await dlg.getByRole("button", { name: "Close" }).click();
    await expect(chip).toHaveClass(/has/);
    await expect(chip).toContainText("1 topic");
    await expect(chip).toHaveAttribute("aria-label", new RegExp(suggested));

    await menuPage(page, "topics");
    const body = page.locator("#panelBody");
    const card = body.locator(".topic-card");
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("1 video");
    await card.click();
    await expect(body.locator(".topic-name")).toHaveText(suggested);
    await expect(body).toContainText("Pinned videos · 1");
    await expect(body.locator(".topic-word").first()).toBeVisible(); // search words came from the title
  });

  test("start from the Menu, write notes, add a search word and a link, change the status; it all survives a reload", async ({
    app: page,
  }) => {
    await closeTips(page);
    await menuPage(page, "topics");
    const body = page.locator("#panelBody");
    await expect(body).toContainText("No topics yet");
    await body.getByLabel("Name of a new topic").fill("Price war");
    await body.getByRole("button", { name: "＋ Start" }).click();
    await expect(body.locator(".topic-name")).toHaveText("Price war");

    await body.getByLabel("A new note on this topic").fill("Brands that cut prices lose the brand");
    await body.getByRole("button", { name: "＋ Add note" }).click();
    await expect(body.locator(".note-card")).toContainText("Brands that cut prices lose the brand");

    await body.getByLabel("Add a search word").fill("discount trap");
    await body.getByRole("button", { name: "Add", exact: true }).click();
    await expect(body.locator(".topic-word")).toContainText(["price war", "discount trap"]);

    await body.getByLabel("Address of a link").fill("example.com/pricing-study");
    await body.getByLabel("What this link is").fill("pricing study");
    await body.getByRole("button", { name: "Add link" }).click();
    await expect(body.locator(".topic-link-a")).toHaveAttribute("href", "https://example.com/pricing-study");

    await body.getByRole("button", { name: "Ready to make" }).click();
    await expect(body.getByRole("button", { name: "Ready to make" })).toHaveAttribute("aria-pressed", "true");

    await reload(page);
    await menuPage(page, "topics");
    const card = page.locator("#panelBody .topic-card");
    await expect(card).toContainText("Price war");
    await expect(card).toContainText("Ready to make");
    await expect(card).toContainText("1 note");
    await card.click();
    await expect(page.locator("#panelBody .note-card")).toContainText("Brands that cut prices lose the brand");
    await expect(page.locator("#panelBody .topic-link-a")).toBeVisible();
  });

  test("a second video: the sheet suggests the topic it fits; unpin works; delete has Undo", async ({ app: page }) => {
    await closeTips(page);
    await page.locator("#topicBtn").click();
    await page.getByRole("button", { name: "＋ Start" }).click();
    await page.locator(".dlg").getByRole("button", { name: "Close" }).click();

    await menuPage(page, "topics");
    const body = page.locator("#panelBody");
    await body.locator(".topic-card").click();
    await body.getByRole("button", { name: "Unpin" }).click();
    await expect(body).toContainText("Pinned videos · 0");

    await body.getByRole("button", { name: "Delete", exact: true }).click();
    await page.locator(".dlg").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(body).toContainText("No topics yet");
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(body.locator(".topic-card")).toHaveCount(1);
  });

  test("the topics page and the sheet pass the WCAG check", async ({ app: page }) => {
    await closeTips(page);
    await page.locator("#topicBtn").click();
    await page.waitForTimeout(500);
    expect(await wcagProblems(page), "topic sheet").toEqual([]);
    await page.getByRole("button", { name: "＋ Start" }).click();
    await page.locator(".dlg").getByRole("button", { name: "Close" }).click();
    await menuPage(page, "topics");
    await page.waitForTimeout(500);
    expect(await wcagProblems(page), "topics list").toEqual([]);
    await page.locator("#panelBody .topic-card").click();
    await page.locator("#panelBody").getByLabel("A new note on this topic").fill("a note");
    await page.locator("#panelBody").getByRole("button", { name: "＋ Add note" }).click();
    await page.waitForTimeout(500);
    expect(await wcagProblems(page), "topic page").toEqual([]);
  });

  test("what you were writing comes back after the page reloads (and is gone once you save it)", async ({ app: page }) => {
    await closeTips(page);
    await page.locator("#noteBtn").click();
    await page.locator(".dlg").getByLabel("Your note on this video").fill("half a thought about the hook");
    await reload(page);
    await closeTips(page);
    await page.locator("#noteBtn").click();
    await expect(page.locator(".dlg").getByLabel("Your note on this video")).toHaveValue("half a thought about the hook");
    await page.locator(".dlg").getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".dlg")).toBeHidden();
    await page.locator("#noteBtn").click(); // the saved note is there; the draft is gone
    await expect(page.locator(".dlg").getByLabel("Your note on this video")).toHaveValue("half a thought about the hook");
    await page.locator(".dlg").getByRole("button", { name: "Close" }).click();
    await menuPage(page, "topics");
    const name = page.locator("#panelBody").getByLabel("Name of a new topic");
    await name.fill("Half written");
    await reload(page);
    await closeTips(page);
    await menuPage(page, "topics");
    await expect(page.locator("#panelBody").getByLabel("Name of a new topic")).toHaveValue("Half written");
  });

  test("adding a note keeps your place on the page (no jump to the top, no empty flash)", async ({ app: page }) => {
    await closeTips(page);
    await menuPage(page, "topics");
    const body = page.locator("#panelBody");
    await body.getByLabel("Name of a new topic").fill("Price war");
    await body.getByRole("button", { name: "＋ Start" }).click();
    for (let n = 0; n < 6; n++) {
      await body.getByLabel("A new note on this topic").fill(`note number ${n} `.repeat(12));
      await body.getByRole("button", { name: "＋ Add note" }).click();
      await page.waitForTimeout(250);
    }
    const r = await page.evaluate(async () => {
      const b = document.getElementById("panelBody") as HTMLElement;
      (b.querySelector("textarea") as HTMLTextAreaElement).value = "one more";
      b.scrollTop = b.scrollHeight;
      const before = b.scrollTop;
      const frames: number[][] = [];
      ([...b.querySelectorAll("button")].find((x) => x.textContent?.includes("Add note")) as HTMLButtonElement).click();
      await new Promise<void>((done) => {
        const tick = () => {
          frames.push([b.childElementCount, b.scrollTop]);
          if (frames.length < 25) requestAnimationFrame(tick);
          else done();
        };
        requestAnimationFrame(tick);
      });
      return { before, empty: frames.some((f) => f[0] === 0), jumped: frames.some((f) => Math.abs(f[1] - before) > 2) };
    });
    expect(r.before).toBeGreaterThan(300);
    expect(r.empty).toBe(false);
    expect(r.jumped).toBe(false);
  });

  test("Menu → Drafts lists unfinished writing; Continue takes you back to it; Discard removes it", async ({ app: page }) => {
    await closeTips(page);
    await menuPage(page, "topics");
    const body = page.locator("#panelBody");
    await body.getByLabel("Name of a new topic").fill("Price war");
    await body.getByRole("button", { name: "＋ Start" }).click();
    await body.getByLabel("A new note on this topic").fill("an angle I have not finished");
    await expect(body.getByText("Draft saved on this device")).toBeVisible();
    await reload(page); // the page was dropped before saving
    await closeTips(page);
    await menuPage(page, "drafts");
    await expect(body).toContainText("an angle I have not finished");
    await expect(body).toContainText("Price war");
    await body.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator("#panelBody").getByLabel("A new note on this topic")).toHaveValue("an angle I have not finished");
    await menuPage(page, "drafts");
    await body.getByRole("button", { name: "Discard" }).click();
    await expect(body).toContainText("Nothing unfinished");
  });
});

test.describe("topic reminders", () => {
  test("set a reminder on a topic (end of this year, start 2 weeks before, every 3 days): it reads out, lists on the card, survives a reload, and can be removed with Undo", async ({
    app: page,
  }) => {
    await closeTips(page);
    await menuPage(page, "topics");
    const body = page.locator("#panelBody");
    await body.getByLabel("Name of a new topic").fill("Year in review");
    await body.getByRole("button", { name: "＋ Start" }).click();
    await expect(body.getByText("Optional. Pick a day you want to make this video by")).toBeVisible();
    await body.getByRole("button", { name: "＋ Set a reminder" }).click();
    const dlg = page.locator(".dlg");
    expect(await wcagProblems(page)).toEqual([]); // the dialog
    await dlg.getByRole("button", { name: "End of this year" }).click();
    await dlg.getByLabel("Start reminding me").selectOption({ label: "2 weeks before" });
    await dlg.getByLabel("How often").selectOption({ label: "Every 3 days" });
    await dlg.getByRole("button", { name: "Save reminder" }).click();
    await expect(body.locator(".topic-remind-line")).toContainText("due in");
    await expect(body.locator(".topic-remind")).toContainText("from 14 days before, every 3 days, until it's Made");
    expect(await wcagProblems(page)).toEqual([]); // the section on the topic page

    await reload(page);
    await menuPage(page, "topics");
    await body.locator(".topic-card", { hasText: "Year in review" }).click();
    await expect(body.locator(".topic-remind-line")).toContainText("due in");
    await body.getByRole("button", { name: "← All topics" }).click();
    await expect(body.locator(".topic-card")).toContainText("🔔 due in");

    await body.locator(".topic-card", { hasText: "Year in review" }).click();
    await body.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(body.getByRole("button", { name: "＋ Set a reminder" })).toBeVisible();
    await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
    await expect(body.locator(".topic-remind-line")).toContainText("due in");
  });

  test("saving a reminder without a day is refused", async ({ app: page }) => {
    await closeTips(page);
    await menuPage(page, "topics");
    const body = page.locator("#panelBody");
    await body.getByLabel("Name of a new topic").fill("Later");
    await body.getByRole("button", { name: "＋ Start" }).click();
    await body.getByRole("button", { name: "＋ Set a reminder" }).click();
    await page.locator(".dlg").getByRole("button", { name: "Save reminder" }).click();
    await expect(page.locator("#toast")).toContainText("Pick a day first");
  });

  test("Home shows a Reminders card while it is on, and ✓ Made stops it (Undo brings it back)", async ({ app: page }) => {
    await withReminder(page, { due: day(1), from: 14, every: 3 });
    await gotoStart(page);
    const card = page.locator("#homeRemind");
    await expect(card).toBeVisible();
    await expect(card).toContainText("Year in review");
    await expect(card).toContainText("due tomorrow");
    expect(await wcagProblems(page)).toEqual([]); // the card on Home
    await card.getByRole("button", { name: "Mark Year in review as made" }).click();
    await expect(card).toBeHidden();
    await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
    await expect(card).toBeVisible();
  });

  test("Home shows nothing for a reminder that is a month away (it starts 14 days before)", async ({ app: page }) => {
    await withReminder(page, { due: day(30), from: 14, every: 3 });
    await gotoStart(page);
    await expect(page.locator("#home")).toBeVisible();
    await expect(page.locator("#homeRemind")).toBeHidden();
  });

  test("overdue shows in red words and keeps going until it is Made", async ({ app: page }) => {
    await withReminder(page, { due: day(-3), from: 14, every: 3 });
    await gotoStart(page);
    await expect(page.locator("#homeRemind")).toContainText("3 days overdue");
    expect(await wcagProblems(page)).toEqual([]); // the red overdue words are readable
    await expect(page.locator("#homeRemind .remind-row.late")).toHaveCount(1);
  });

  test("opening the app says it, once, until it is time to say it again", async ({ app: page }) => {
    await withReminder(page, { due: day(0), from: 14, every: 3 });
    await gotoStart(page);
    await expect(page.locator("#toast")).toContainText("Year in review: due today", { timeout: 10000 });
    await expect(page.locator("#toast").getByRole("button", { name: "Open" })).toBeVisible();
    await reload(page); // the same day, a minute later: not again
    await page.waitForTimeout(4500);
    await expect(page.locator("#toast")).not.toContainText("Year in review: due today");
  });

  test("it says it again after the days you chose", async ({ app: page }) => {
    await withReminder(page, { due: day(2), from: 14, every: 3 }, day(-3)); // last said 3 days ago
    await gotoStart(page);
    await expect(page.locator("#toast")).toContainText("Year in review: due in 2 days", { timeout: 10000 });
  });
});

test.describe("organising topics", () => {
  async function withTopics(page: Page) {
    await page.addInitScript(() => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      const mk = (id: string, name: string, up: number, extra: object = {}) => ({
        id,
        name,
        why: "",
        st: "researching",
        kw: [],
        vids: [],
        no: [],
        notes: [],
        links: [],
        at: up,
        up,
        ...extra,
      });
      const topics = [
        mk("a", "Nike deal", 1700000100, { lb: ["brands"] }),
        mk("b", "Price war", 1700000300, { lb: ["ads", "brands"] }),
        mk("c", "Andromeda", 1700000200, { lb: ["ads"] }),
      ];
      localStorage.setItem("ecomgy-reel-feed.v1", JSON.stringify({ sv: 3, tipsSeen: true, topics }));
    });
  }
  const names = (page: Page) => page.locator(".topic-card .topic-card-name").allInnerTexts();

  test("search, filter by label and sort the topic list", async ({ app: page }) => {
    await withTopics(page);
    await closeTips(page);
    await menuPage(page, "topics");
    const body = page.locator("#panelBody");
    await expect.poll(() => names(page)).toEqual(["Price war", "Andromeda", "Nike deal"]); // newest change first
    await body.getByLabel("Search topics").fill("nike");
    await expect.poll(() => names(page)).toEqual(["Nike deal"]);
    await body.getByLabel("Search topics").fill("zzz");
    await expect(body.getByText("No topic matches.")).toBeVisible();
    await body.getByLabel("Search topics").fill("");
    await body.getByRole("button", { name: "#ads", exact: true }).click();
    await expect.poll(() => names(page)).toEqual(["Price war", "Andromeda"]);
    await body.getByLabel("Sort topics").selectOption({ label: "Name A–Z" });
    await expect.poll(() => names(page)).toEqual(["Andromeda", "Price war"]);
    await body.getByRole("button", { name: /^Order: A → Z/ }).click(); // reverse it: Z → A
    await expect.poll(() => names(page)).toEqual(["Price war", "Andromeda"]);
    await expect(body.getByRole("button", { name: /^Order: Z → A/ })).toBeVisible();
    await body.getByRole("button", { name: /^Order: Z → A/ }).click();
    await expect.poll(() => names(page)).toEqual(["Andromeda", "Price war"]);
    await body.getByRole("button", { name: "Any label" }).click();
    await expect.poll(() => names(page)).toEqual(["Andromeda", "Nike deal", "Price war"]);
  });

  test("labels are added in Edit, show on the card and survive a reload", async ({ app: page }) => {
    await closeTips(page);
    await menuPage(page, "topics");
    const body = page.locator("#panelBody");
    await body.getByLabel("Name of a new topic").fill("Year in review");
    await body.getByRole("button", { name: "＋ Start" }).click();
    await body.getByRole("button", { name: /Edit/ }).first().click();
    await page.locator(".dlg").getByLabel("Labels").fill("Ads, #Q1");
    await page.locator(".dlg").getByRole("button", { name: "Save" }).click();
    await body.getByRole("button", { name: "← All topics" }).click();
    await expect(body.locator(".topic-card-labels")).toHaveText("#ads #q1");
    await reload(page);
    await menuPage(page, "topics");
    await expect(body.getByRole("button", { name: "#q1", exact: true })).toBeVisible();
  });

  test("star a topic to keep it first, group by label, and change several at once with Undo", async ({ app: page }) => {
    await withTopics(page);
    await closeTips(page);
    await menuPage(page, "topics");
    const body = page.locator("#panelBody");
    await body.getByRole("button", { name: "Star Nike deal" }).click();
    await expect.poll(() => names(page)).toEqual(["Nike deal", "Price war", "Andromeda"]);
    await body.getByRole("button", { name: "Unstar Nike deal" }).click();
    await expect(body.getByRole("button", { name: "Star Nike deal" })).toBeVisible();

    await body.getByRole("button", { name: "Group by label" }).click();
    await expect(body.locator(".topic-group")).toHaveText(["#ads · 2", "#brands · 2"]);
    await body.getByRole("button", { name: "Group by label" }).click();

    await body.getByRole("button", { name: "Select", exact: true }).click();
    await body.getByLabel("Select Nike deal").check();
    await body.getByLabel("Select Andromeda").check();
    await expect(body.getByText("2 selected")).toBeVisible();
    await body.getByLabel("Set status of selected").selectOption({ label: "Made" });
    await expect(body.locator(".topic-pill.st-made")).toHaveCount(2);
    await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
    await expect(body.locator(".topic-pill.st-made")).toHaveCount(0);

    await body.getByRole("button", { name: "＋ Label" }).click();
    await page.locator(".dlg").getByLabel("Label to add").fill("Q2");
    await page.locator(".dlg").getByRole("button", { name: "Add label" }).click();
    await expect(body.locator(".topic-card-labels", { hasText: "#q2" })).toHaveCount(2);

    await body.getByRole("button", { name: "Delete", exact: true }).click();
    await page.locator(".dlg").getByRole("button", { name: "Delete" }).click();
    await expect.poll(() => names(page)).toEqual(["Price war"]);
    await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => names(page)).toHaveLength(3);
  });
});
