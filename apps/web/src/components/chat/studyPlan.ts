import * as Schema from "effect/Schema";
import * as Option from "effect/Option";

const Plan = Schema.Struct({
  goal: Schema.String,
  topics: Schema.Array(
    Schema.Struct({
      id: Schema.NonEmptyString,
      title: Schema.NonEmptyString,
      needs: Schema.Array(Schema.String),
      note: Schema.String,
      state: Schema.Literals(["planned", "learning", "understood"]),
      question: Schema.String,
      answer: Schema.String,
      next: Schema.String,
    }),
  ),
});
export type StudyPlan = typeof Plan.Type;
const decodePlan = Schema.decodeOption(Schema.fromJsonString(Plan));
export const parsePlan = (contents: string) => Option.getOrNull(decodePlan(contents));

export function reviewQueue(plan: StudyPlan, today: string) {
  return plan.topics
    .filter((t) => t.state !== "planned" && t.question && t.next && t.next <= today)
    .sort(
      (a, b) =>
        a.next.localeCompare(b.next) ||
        Number(a.state === "understood") - Number(b.state === "understood"),
    );
}
