import { describe, expect, it } from "vitest";
import { activeReminders, daysUntil, describe as describeReminder, localDay, quickDays, toNag, whenText } from "../../src/reminderdata";
import { applyTopicOp, mergeTopics, normReminder, normTopic, type Topic } from "../../src/topicdata";

const topic = (over: Partial<Topic> = {}): Topic =>
  ({
    id: "t1",
    name: "Year in review",
    why: "",
    st: "researching",
    kw: [],
    vids: [],
    no: [],
    notes: [],
    links: [],
    at: 1,
    up: 1,
    ...over,
  }) as Topic;

describe("reminder days", () => {
  it("counts whole calendar days, across month and year ends", () => {
    expect(daysUntil("2026-12-31", "2026-12-01")).toBe(30);
    expect(daysUntil("2027-01-01", "2026-12-31")).toBe(1);
    expect(daysUntil("2026-12-01", "2026-12-01")).toBe(0);
    expect(daysUntil("2026-11-28", "2026-12-01")).toBe(-3);
    expect(daysUntil("2028-03-01", "2028-02-28")).toBe(2); // a leap year
  });

  it("says it in words", () => {
    expect(whenText(12)).toBe("due in 12 days");
    expect(whenText(1)).toBe("due tomorrow");
    expect(whenText(0)).toBe("due today");
    expect(whenText(-1)).toBe("1 day overdue");
    expect(whenText(-4)).toBe("4 days overdue");
  });

  it("quick picks: end of this month, end of this year, a week from now", () => {
    expect(quickDays(new Date(2026, 1, 10))).toEqual({ month: "2026-02-28", year: "2026-12-31", week: "2026-02-17" });
    expect(quickDays(new Date(2026, 11, 30))).toEqual({ month: "2026-12-31", year: "2026-12-31", week: "2027-01-06" });
    expect(localDay(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("a reminder on a topic", () => {
  it("is cleaned: a real day only, and sensible limits", () => {
    expect(normReminder({ due: "2026-12-31", from: 14, every: 3 })).toEqual({ due: "2026-12-31", from: 14, every: 3 });
    expect(normReminder({ due: "2026-02-31" })).toBeUndefined(); // there is no 31 Feb
    expect(normReminder({ due: "soon" })).toBeUndefined();
    expect(normReminder(null)).toBeUndefined();
    expect(normReminder({ due: "2026-12-31", from: 9999, every: 0 })).toEqual({ due: "2026-12-31", from: 365, every: 1 });
    expect(normReminder({ due: "2026-12-31" })).toEqual({ due: "2026-12-31", from: 14, every: 3 }); // defaults
  });

  it("is kept with the topic, and a topic without one stays as it was", () => {
    expect(normTopic({ id: "a", name: "A", rm: { due: "2026-12-31", from: 7, every: 2 } })?.rm).toEqual({
      due: "2026-12-31",
      from: 7,
      every: 2,
    });
    expect(normTopic({ id: "a", name: "A", rm: { due: "nope" } })).not.toHaveProperty("rm");
    expect(normTopic({ id: "a", name: "A" })).not.toHaveProperty("rm");
  });

  it("is set, left alone by a change that says nothing about it, and removed by null", () => {
    const topics = [topic()];
    const set = { t: "topicSet" as const, id: "t1", name: "Year in review", why: "", st: "researching" as const, kw: [] as string[] };
    applyTopicOp(topics, { ...set, up: 10, rm: { due: "2026-12-31", from: 14, every: 3 } });
    expect(topics[0].rm?.due).toBe("2026-12-31");
    applyTopicOp(topics, { ...set, up: 11, name: "Year review" }); // an older app's change: no `rm` in it
    expect(topics[0].rm?.due).toBe("2026-12-31");
    applyTopicOp(topics, { ...set, up: 5, rm: null }); // an older change loses to the newer one
    expect(topics[0].rm?.due).toBe("2026-12-31");
    applyTopicOp(topics, { ...set, up: 12, rm: null });
    expect(topics[0]).not.toHaveProperty("rm");
  });

  it("comes along when two copies are merged", () => {
    const into = [topic({ up: 1 })];
    mergeTopics(into, [topic({ up: 9, rm: { due: "2026-12-31", from: 14, every: 3 } })]);
    expect(into[0].rm?.due).toBe("2026-12-31");
  });
});

describe("which reminders are on, and when to say it again", () => {
  const rm = { due: "2026-12-31", from: 14, every: 3 };
  it("starts `from` days before the day and runs on after it, until the topic is Made", () => {
    const t = topic({ rm });
    expect(activeReminders([t], "2026-12-01")).toEqual([]); // 30 days ahead: not yet
    expect(activeReminders([t], "2026-12-17").map((d) => d.left)).toEqual([14]); // the first day
    expect(activeReminders([t], "2026-12-31").map((d) => d.left)).toEqual([0]);
    expect(activeReminders([t], "2027-01-05").map((d) => d.left)).toEqual([-5]); // overdue, still on
    expect(activeReminders([{ ...t, st: "made" }], "2026-12-31")).toEqual([]); // finished: it stops
    expect(activeReminders([topic()], "2026-12-31")).toEqual([]); // no reminder
  });

  it("puts the most urgent first", () => {
    const a = topic({ id: "a", rm: { due: "2026-12-20", from: 30, every: 1 } });
    const b = topic({ id: "b", rm: { due: "2026-12-10", from: 30, every: 1 } });
    expect(activeReminders([a, b], "2026-12-05").map((d) => d.t.id)).toEqual(["b", "a"]);
  });

  it("says it again only after `every` days", () => {
    const list = activeReminders([topic({ rm })], "2026-12-20");
    expect(toNag(list, {}, "2026-12-20")).toHaveLength(1); // never said
    expect(toNag(list, { t1: "2026-12-20" }, "2026-12-20")).toHaveLength(0); // said today
    expect(toNag(list, { t1: "2026-12-18" }, "2026-12-20")).toHaveLength(0); // 2 days ago, every 3
    expect(toNag(list, { t1: "2026-12-17" }, "2026-12-20")).toHaveLength(1); // 3 days ago
  });

  it("reads out in one line", () => {
    expect(describeReminder({ due: "2026-12-31", from: 14, every: 3 })).toMatch(/from 14 days before, every 3 days, until it's Made/);
    expect(describeReminder({ due: "2026-12-31", from: 365, every: 1 })).toMatch(/from now, every day/);
    expect(describeReminder({ due: "2026-12-31", from: 0, every: 7 })).toMatch(/on the day, every 7 days/);
  });
});
