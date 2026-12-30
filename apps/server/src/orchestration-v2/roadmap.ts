import type { ThreadRoadmap } from "@t3tools/contracts/orchestrationV2";

export const roadmapInstructions =
  "For relevant goal work, use t3_roadmap_read to check this chat’s user-defined milestones. Work on the first unfinished one within the user’s request. Only after verifying its criteria, call t3_roadmap_complete with the revision and concise proof. Read again before continuing. If tools are unavailable, report progress without claiming a tick.";

export function roadmapContext(roadmap: ThreadRoadmap | undefined) {
  const current = roadmap?.items.find((item) => item.proof === null);
  if (!roadmap || !current) return "";
  return [
    roadmapInstructions,
    "Revision: " + roadmap.revision,
    "Milestone: " + current.title,
    "Done when: " + (current.criteria || "the stated outcome is verified"),
  ].join("\n");
}
