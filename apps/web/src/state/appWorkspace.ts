import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { projectWorkspace, type AppWorkspace } from "@t3tools/shared/learnWorkspace";
import * as Schema from "effect/Schema";
import { Atom } from "effect/reactivity";

import { readLocalStorageValue, writeLocalStorageValue } from "../hooks/useLocalStorage";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { environmentProjects } from "./projects";
import { serverEnvironment } from "./server";

/**
 * Which app the window shows: T3 Code (coding projects) or T3 Learn (projects inside
 * `~/T3 Learn`). A per-device view preference, like a sidebar filter, so it lives in
 * local storage rather than server settings.
 */
const APP_WORKSPACE_KEY = "t3code:app-workspace";
const AppWorkspaceSchema = Schema.Literals(["code", "learn"]);

const appWorkspaceAtom = Atom.make<AppWorkspace>(
  readLocalStorageValue(APP_WORKSPACE_KEY, "code", AppWorkspaceSchema),
).pipe(Atom.keepAlive, Atom.withLabel("app-workspace"));

export function useAppWorkspace(): AppWorkspace {
  return useAtomValue(appWorkspaceAtom);
}

export function setAppWorkspace(workspace: AppWorkspace): void {
  if (workspace === "code") void window.desktopBridge?.openLearnSession?.("");
  writeLocalStorageValue(APP_WORKSPACE_KEY, workspace, "code", AppWorkspaceSchema);
  appAtomRegistry.set(appWorkspaceAtom, workspace);
}

function workspaceOfProject(
  project: Pick<EnvironmentProject, "workspaceRoot" | "isLearnProject">,
  homeDirectory: string | undefined,
): AppWorkspace {
  return project.isLearnProject ? "learn" : projectWorkspace(homeDirectory, project.workspaceRoot);
}

/** The projects the active workspace shows, across environments. */
export const workspaceProjectsAtom = Atom.make((get) => {
  const workspace = get(appWorkspaceAtom);
  const projects = get(environmentProjects.projectsAtom);
  const visible = projects.filter(
    (project) =>
      workspaceOfProject(
        project,
        get(serverEnvironment.configValueAtom(project.environmentId))?.homeDirectory,
      ) === workspace,
  );
  return visible.length === projects.length ? projects : visible;
}).pipe(Atom.withLabel("app-workspace-projects"));

const NO_HIDDEN_PROJECTS = null;

/** One environment's projects that belong to the other workspace; null when none. */
export const hiddenWorkspaceProjectIdsAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get): ReadonlySet<ProjectId> | null => {
    const workspace = get(appWorkspaceAtom);
    const homeDirectory = get(serverEnvironment.configValueAtom(environmentId))?.homeDirectory;
    const hidden = new Set<ProjectId>();
    for (const project of get(environmentProjects.projectsAtom)) {
      if (project.environmentId !== environmentId) continue;
      if (workspaceOfProject(project, homeDirectory) !== workspace) hidden.add(project.id);
    }
    return hidden.size === 0 ? NO_HIDDEN_PROJECTS : hidden;
  }).pipe(
    Atom.withEquality(
      (a: ReadonlySet<ProjectId> | null, b: ReadonlySet<ProjectId> | null) =>
        a === b ||
        (a !== null && b !== null && a.size === b.size && [...a].every((id) => b.has(id))),
    ),
    Atom.withLabel(`app-workspace-hidden-projects:${environmentId}`),
  ),
);
