import { describe, expect, it } from "vitest";
import { applyTopicOp, mergeTopics, normLabels, normTopic, type Topic } from "../../src/topicdata";
import { allLabels, groupByLabel, matchesTopic, sortTopics } from "../../src/topicfind";

const topic = (over: Partial<Topic> = {}): Topic =>
  ({
    id: "t1",
    name: "Price war",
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

describe("labels on a topic", () => {
  it("are cleaned: lower case, no #, no repeats, limited", () => {
    expect(normLabels([" Ads ", "#ADS", "q1 plan", "", 5])).toEqual(["ads", "q1 plan"]);
    expect(normLabels("nope")).toEqual([]);
    expect(normLabels(Array.from({ length: 20 }, (_, i) => `l${i}`))).toHaveLength(8);
  });

  it("are kept with the topic, and a topic without any stays as it was", () => {
    expect(normTopic({ id: "a", name: "A", lb: ["Ads"] })?.lb).toEqual(["ads"]);
    expect(normTopic({ id: "a", name: "A" })).not.toHaveProperty("lb");
  });

  it("are set, left alone by a change that says nothing about them, and removed by an empty list", () => {
    const topics = [topic()];
    const set = { t: "topicSet" as const, id: "t1", name: "Price war", why: "", st: "researching" as const, kw: [] as string[] };
    applyTopicOp(topics, { ...set, up: 10, lb: ["ads"] });
    expect(topics[0].lb).toEqual(["ads"]);
    applyTopicOp(topics, { ...set, up: 11, name: "Price wars" }); // an older app's change: no `lb`
    expect(topics[0].lb).toEqual(["ads"]);
    applyTopicOp(topics, { ...set, up: 5, lb: [] }); // older than what is here: ignored
    expect(topics[0].lb).toEqual(["ads"]);
    applyTopicOp(topics, { ...set, up: 12, lb: [] });
    expect(topics[0]).not.toHaveProperty("lb");
  });

  it("come along when two copies are merged", () => {
    const into = [topic({ up: 1 })];
    mergeTopics(into, [topic({ up: 9, lb: ["ads"] })]);
    expect(into[0].lb).toEqual(["ads"]);
  });
});

describe("finding and ordering topics", () => {
  const a = topic({ id: "a", name: "Nike deal", up: 5, lb: ["brands"], kw: ["jordan"], rm: { due: "2026-12-31", from: 14, every: 3 } });
  const b = topic({ id: "b", name: "Price war", up: 9, lb: ["ads", "brands"], vids: [{ id: "v", at: 1, ti: "" }] });
  const c = topic({
    id: "c",
    name: "Andromeda",
    up: 7,
    notes: [{ i: "n", x: "creative diversity", at: 1 }],
    rm: { due: "2026-12-10", from: 14, every: 3 },
  });

  it("lists labels, most used first", () => {
    expect(allLabels([a, b, c])).toEqual(["brands", "ads"]);
  });

  it("searches every typed word in the name, search words, labels and notes", () => {
    expect(matchesTopic(a, "jordan")).toBe(true);
    expect(matchesTopic(a, "nike jor")).toBe(true);
    expect(matchesTopic(a, "nike price")).toBe(false);
    expect(matchesTopic(c, "DIVERSITY")).toBe(true);
    expect(matchesTopic(b, "", "ads")).toBe(true);
    expect(matchesTopic(a, "", "ads")).toBe(false);
  });

  it("sorts by recent change, name, due date (no day last) and video count", () => {
    expect(sortTopics([a, b, c], "updated").map((t) => t.id)).toEqual(["b", "c", "a"]);
    expect(sortTopics([a, b, c], "name").map((t) => t.id)).toEqual(["c", "a", "b"]);
    expect(sortTopics([a, b, c], "due").map((t) => t.id)).toEqual(["c", "a", "b"]);
    expect(sortTopics([a, b, c], "videos").map((t) => t.id)[0]).toBe("b");
  });

  it("the order can be reversed: Z–A, oldest first, fewest first; no due day still last", () => {
    expect(sortTopics([a, b, c], "updated", true).map((t) => t.id)).toEqual(["a", "c", "b"]);
    expect(sortTopics([a, b, c], "name", true).map((t) => t.id)).toEqual(["b", "a", "c"]);
    expect(
      sortTopics([a, b, c], "videos", true)
        .map((t) => t.id)
        .at(-1),
    ).toBe("b");
    const due = sortTopics([a, b, c], "due", true).map((t) => t.id);
    expect(due.at(-1)).toBe(
      sortTopics([a, b, c], "due")
        .map((t) => t.id)
        .at(-1),
    ); // the one with no day is last both ways
  });
});

describe("starred topics and groups", () => {
  const a = topic({ id: "a", name: "A", up: 9, lb: ["ads"] });
  const b = topic({ id: "b", name: "B", up: 5, pn: true });
  const c = topic({ id: "c", name: "C", up: 7, lb: ["ads", "q1"] });

  it("a star is kept, left alone by a change that says nothing, and removed by false", () => {
    expect(normTopic({ id: "a", name: "A", pn: true })?.pn).toBe(true);
    expect(normTopic({ id: "a", name: "A", pn: "yes" })).not.toHaveProperty("pn");
    const topics = [topic()];
    const set = { t: "topicSet" as const, id: "t1", name: "Price war", why: "", st: "researching" as const, kw: [] as string[] };
    applyTopicOp(topics, { ...set, up: 10, pn: true });
    expect(topics[0].pn).toBe(true);
    applyTopicOp(topics, { ...set, up: 11 });
    expect(topics[0].pn).toBe(true);
    applyTopicOp(topics, { ...set, up: 12, pn: false });
    expect(topics[0]).not.toHaveProperty("pn");
  });

  it("starred topics come first, in every sort", () => {
    expect(sortTopics([a, b, c], "updated").map((t) => t.id)).toEqual(["b", "a", "c"]);
    expect(sortTopics([a, b, c], "name").map((t) => t.id)).toEqual(["b", "a", "c"]);
  });

  it("groups by label: most used first, a topic with two labels is in both, no label last", () => {
    const g = groupByLabel([a, b, c]);
    expect(g.map((x) => x.label)).toEqual(["ads", "q1", ""]);
    expect(g[0].topics.map((t) => t.id)).toEqual(["a", "c"]);
    expect(g[2].topics.map((t) => t.id)).toEqual(["b"]);
  });
});
