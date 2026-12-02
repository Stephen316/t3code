import { expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import { moveThreadToSubproject, moveSubproject, SidebarSubproject } from "./useSidebarSubprojects";

it("moves a chat between groups without duplicating it or changing other chats", () => {
  const groups = [
    { id: "chemistry", name: "Chemistry", threadKeys: ["host:chat", "host:other"] },
    { id: "physics", name: "Physics", threadKeys: [] },
  ];
  const moved = moveThreadToSubproject(groups, "host:chat", "physics");
  expect(moved.map((group) => group.threadKeys)).toEqual([["host:other"], ["host:chat"]]);
  expect(moveThreadToSubproject(moved, "host:chat", "physics")).toEqual(moved);
  expect(moveThreadToSubproject(moved, "host:chat", null).map((group) => group.threadKeys)).toEqual(
    [["host:other"], []],
  );
  expect(groups[0]!.threadKeys).toEqual(["host:chat", "host:other"]);
});

it("ignores a stale destination and scopes equal chat IDs by environment", () => {
  const groups = [{ id: "course", name: "Course", threadKeys: ["host-a:chat", "host-b:chat"] }];
  expect(moveThreadToSubproject(groups, "host-a:chat", "deleted")).toBe(groups);
  expect(moveThreadToSubproject(groups, "host-a:chat", null)[0]!.threadKeys).toEqual([
    "host-b:chat",
  ]);
});

it("validates persisted group data", () => {
  const decode = Schema.decodeUnknownSync(Schema.Array(SidebarSubproject));
  expect(decode([{ id: "course", name: "Course", threadKeys: [] }])).toHaveLength(1);
  expect(() => decode([{ id: "course", name: "Course", threadKeys: [42] }])).toThrow();
});

it("reorders subprojects and moves their contents intact between projects", () => {
  const state = {
    college: [
      { id: "chem", name: "Chemistry", threadKeys: ["host:chat"] },
      { id: "phys", name: "Physics", threadKeys: [] },
    ],
    personal: [{ id: "notes", name: "Notes", threadKeys: [] }],
  };
  const reordered = moveSubproject(state, "college", "phys", "college", "chem");
  expect(reordered.college!.map((group) => group.id)).toEqual(["phys", "chem"]);
  const moved = moveSubproject(reordered, "college", "chem", "personal", "notes");
  expect(moved.college!.map((group) => group.id)).toEqual(["phys"]);
  expect(moved.personal![0]).toEqual({
    id: "chem",
    name: "Chemistry",
    threadKeys: ["host:chat"],
    sourceProjectKey: "college",
  });
  expect(moveSubproject(moved, "college", "chem", "personal")).toBe(moved);
  expect(state.college).toHaveLength(2);
});
