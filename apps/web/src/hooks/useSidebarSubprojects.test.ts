import { expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import {
  filterTopLevelProjects,
  moveThreadToSubproject,
  moveSubproject,
  SidebarSubproject,
  subprojectWorkspacePath,
  findSubprojectWorkspace,
} from "./useSidebarSubprojects";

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
  const mapped = {
    id: "course",
    name: "Course",
    threadKeys: [],
    workspaceProjects: { host: "child" },
  };
  expect(decode([mapped])).toEqual([mapped]);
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

it("resolves subproject folders within their parent workspace on Unix and Windows", () => {
  expect(subprojectWorkspacePath("/college", "Chemistry")).toBe("/college/Chemistry");
  expect(subprojectWorkspacePath("C:\\College", "Chemistry")).toBe("C:\\College\\Chemistry");
  for (const name of ["", ".", "..", "../outside", "a/b", "a\\b", "/tmp", "C:outside"]) {
    expect(() => subprojectWorkspacePath("/college", name)).toThrow();
  }
});

it("selects the subfolder workspace rather than the parent, and retains it across renames", () => {
  const parent = { id: "parent", environmentId: "host", workspaceRoot: "/College" };
  const child = { id: "child", environmentId: "host", workspaceRoot: "/College/Chemistry" };
  const remote = { ...child, environmentId: "remote" };
  const group = { id: "chem", name: "Chemistry", threadKeys: [] };
  expect(findSubprojectWorkspace([parent, remote, child], parent, group)).toBe(child);
  expect(findSubprojectWorkspace([parent, remote], parent, group)).toBeUndefined();
  expect(
    findSubprojectWorkspace([parent, child], parent, {
      ...group,
      name: "Renamed",
      workspaceProjects: { host: child.id },
    }),
  ).toBe(child);
  expect(
    findSubprojectWorkspace([parent, child], parent, {
      ...group,
      name: "Physics",
      workspaceProjects: { remote: child.id },
    }),
  ).toBeUndefined();
});

it("keeps subproject workspaces out of the directory, scoped by environment", () => {
  const parent = {
    projectKey: "parent",
    memberProjectRefs: [{ environmentId: "host", projectId: "parent" }],
  };
  const child = {
    projectKey: "child",
    memberProjectRefs: [{ environmentId: "host", projectId: "child" }],
  };
  const remote = {
    projectKey: "remote",
    memberProjectRefs: [{ environmentId: "remote", projectId: "child" }],
  };
  const projects = [parent, child, remote];
  const groups = {
    parent: [{ id: "chem", name: "Renamed", threadKeys: [], workspaceProjects: { host: "child" } }],
  };
  expect(filterTopLevelProjects(projects, groups)).toEqual([parent, remote]);
  expect(filterTopLevelProjects([child], groups)).toEqual([child]);
  expect(filterTopLevelProjects(projects, { destination: groups.parent })).toEqual(projects);
  expect(filterTopLevelProjects(projects, { remote: groups.parent })).toEqual([parent, remote]);
  expect(filterTopLevelProjects(projects, {})).toEqual(projects);
});
