import { expect, it } from "vite-plus/test";
import { RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { makeThreadFixture } from "../../test-fixtures";
import { projectDirectoryCounts } from "./SidebarProjectDirectory.logic";

it("counts a completed parent once, excluding its child agents and side chats", () => {
  const parent = makeThreadFixture({
    lastVisitedAt: "2026-01-01T00:00:00.000Z",
    latestRun: {
      runId: RunId.make("completed-run"),
      status: "completed",
      requestedAt: null,
      startedAt: null,
      completedAt: "2026-01-02T00:00:00.000Z",
      assistantMessageId: null,
    },
    runtime: null,
  });
  const children = [
    { relationshipToParent: "subagent" as const },
    { sideChat: true },
    { workflowStep: true },
    {},
  ].map((lineage, index) => ({
    ...parent,
    id: ThreadId.make(`child-${index}`),
    lineage: { ...parent.lineage, parentThreadId: parent.id, ...lineage },
  }));
  const delegated = new Set([
    scopedThreadKey({ environmentId: parent.environmentId, threadId: children[3]!.id }),
  ]);
  const key = `${parent.environmentId}:${parent.projectId}`;
  const counts = (threads: Parameters<typeof projectDirectoryCounts>[0]) =>
    projectDirectoryCounts(threads, new Set(), delegated, {}).get(key);
  expect(counts([parent, ...children])).toEqual({ live: 0, waiting: 0, complete: 1 });
  expect(counts([{ ...parent, latestRun: null }, ...children])).toEqual({
    live: 0,
    waiting: 0,
    complete: 0,
  });
  const fork = {
    ...parent,
    id: ThreadId.make("user-fork"),
    lineage: {
      ...parent.lineage,
      parentThreadId: parent.id,
      relationshipToParent: "fork" as const,
    },
  };
  expect(counts([parent, ...children, fork])).toEqual({ live: 0, waiting: 0, complete: 2 });
});

it("counts paused tasks as waiting instead of complete and returns them to live when resumed", () => {
  const thread = makeThreadFixture({
    lastVisitedAt: "2026-01-01T00:00:00.000Z",
    latestRun: {
      runId: RunId.make("completed-run"),
      status: "completed",
      requestedAt: null,
      startedAt: null,
      completedAt: "2026-01-02T00:00:00.000Z",
      assistantMessageId: null,
    },
    runtime: null,
  });
  const key = `${thread.environmentId}:${thread.projectId}`;
  const counts = (overrides: Partial<typeof thread>) =>
    projectDirectoryCounts([{ ...thread, ...overrides }], new Set(), new Set(), {}).get(key);
  const runtime = {
    status: "idle" as const,
    activeRunId: null,
    providerInstanceId: thread.providerInstanceId,
    providerName: null,
    lastError: null,
    updatedAt: "2026-01-02T00:00:00.000Z",
  };
  for (const overrides of [
    { runtime },
    { runtime: { ...runtime, status: "running" as const }, blockedOnThreadWait: true },
    { hasPendingApprovals: true },
    { hasPendingUserInput: true },
    { pendingSubagentRequest: "user_input" as const },
  ]) {
    expect(counts(overrides)).toEqual({ live: 0, waiting: 1, complete: 0 });
  }
  expect(counts({ runtime: { ...runtime, status: "running" } })).toEqual({
    live: 1,
    waiting: 0,
    complete: 0,
  });
  expect(counts({ runtime: null })).toEqual({ live: 0, waiting: 0, complete: 1 });
});
