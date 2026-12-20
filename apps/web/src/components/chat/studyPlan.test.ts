import { expect, it } from "vite-plus/test";
import { parsePlan, reviewQueue } from "./studyPlan";

it("rejects malformed agent output", () => {
  expect(parsePlan("bad")).toBeNull();
  expect(parsePlan('{"goal":"a","topics":[{}]}')).toBeNull();
});
it("reviews due questions oldest first and skips planned or future topics", () => {
  const topic = {
    id: "energy",
    title: "Energy",
    needs: [],
    note: "",
    state: "learning",
    next: "2026-12-20",
    question: "What is work?",
    answer: "",
  };
  const plan = parsePlan(
    JSON.stringify({
      goal: "Mechanics",
      topics: [
        topic,
        { ...topic, id: "new", state: "planned" },
        { ...topic, id: "later", next: "2026-12-21" },
        { ...topic, id: "early", next: "2026-12-18" },
      ],
    }),
  );
  expect(plan && reviewQueue(plan, "2026-12-20").map((t) => t.id)).toEqual(["early", "energy"]);
});
