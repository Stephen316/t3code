import { describe, expect, it } from "vite-plus/test";
import * as Option from "effect/Option";
import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { PrimaryConnectionTarget } from "@t3tools/client-runtime/connection";
import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentPresentation } from "../state/environments";
import { logicalProjectEnvironments } from "./useLogicalProjectEnvironments";

function environment(id: string, phase: EnvironmentPresentation["connection"]["phase"]) {
  const environmentId = EnvironmentId.make(id);
  return {
    environmentId,
    label: id,
    displayUrl: null,
    relayManaged: false,
    entry: {
      target: new PrimaryConnectionTarget({
        environmentId,
        label: id,
        httpBaseUrl: "http://localhost:3000",
        wsBaseUrl: "ws://localhost:3000",
      }),
      profile: Option.none(),
      enabled: true,
    },
    connection: { phase, error: null, traceId: null },
    refusedRouteIds: [],
    serverConfig: null,
    pinned: false,
  } satisfies EnvironmentPresentation;
}

describe("scratch device choices", () => {
  it("keeps a saved PC selectable before scratch configuration arrives and during hibernation or reconnection", () => {
    const mac = environment("mac", "connected");
    const project = {
      environmentId: mac.environmentId,
      id: ProjectId.make("scratch"),
      title: "No project",
      workspaceRoot: "/scratch",
      defaultModelSelection: null,
      scripts: [],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      isScratch: true,
    } as const;
    for (const phase of ["connected", "offline", "reconnecting"] as const) {
      const pc = environment("thy-pc", phase);
      const choices = logicalProjectEnvironments({
        activeProject: project,
        scratchDraft: true,
        environments: [pc, mac],
        allProjects: [project],
        primaryEnvironmentId: mac.environmentId,
        projectGroupingSettings: selectProjectGroupingSettings(DEFAULT_CLIENT_SETTINGS),
      });
      expect(choices.map(({ label }) => label)).toEqual(["mac", "thy-pc"]);
      expect(choices[1]?.projectId).toBeNull();
      expect(choices.map((choice) => choice.connected)).toEqual([true, phase === "connected"]);
    }
  });
});
