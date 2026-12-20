import { useAppWorkspace } from "../../state/appWorkspace";
import { toastManager } from "../ui/toast";
import { projectDirectoryCounts } from "./SidebarProjectDirectory.logic";
import { filterTopLevelProjects, useSidebarSubprojects } from "../../hooks/useSidebarSubprojects";
import {
  useQuietThreadShells,
  useHiddenThreadKeys,
  useDelegatedUnderParent,
} from "../../state/entities";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { useGT } from "gt-react";
import { ChevronRightIcon, FolderPlusIcon, SearchIcon, SquarePenIcon } from "lucide-react";
import { useState, type MouseEvent } from "react";

import { useUiStateStore } from "../../uiStateStore";

import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import { SidebarInput } from "../ui/sidebar";

export function SidebarProjectDirectory({
  projects,
  onSelect,
  onAddProject,
  onNewThread,
}: {
  projects: readonly SidebarProjectSnapshot[];
  onSelect: (project: SidebarProjectSnapshot) => void;
  onAddProject: () => void;
  onNewThread: (event: MouseEvent) => void;
}) {
  const gt = useGT();
  const learn = useAppWorkspace() === "learn";
  const openLesson = learn ? window.desktopBridge?.openLearnSession : undefined;
  const [opening, setOpening] = useState<string | null>(null);
  const { byProject } = useSidebarSubprojects();
  const threads = useQuietThreadShells();
  const hidden = useHiddenThreadKeys();
  const delegated = useDelegatedUnderParent();
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const counts = projectDirectoryCounts(threads, hidden, delegated, localVisits);
  const [query, setQuery] = useState("");
  const visible = filterTopLevelProjects(projects, byProject).filter((project) =>
    project.displayName.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-8 items-center gap-2 px-2.5">
        <SearchIcon aria-hidden className="size-4 shrink-0 text-sidebar-muted-foreground" />
        <SidebarInput
          nativeInput
          type="search"
          aria-label={gt`Search projects`}
          placeholder={gt`Search projects`}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <Button variant="ghost" size="icon-sm" aria-label={gt`Add project`} onClick={onAddProject}>
          <FolderPlusIcon />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={gt`New thread`} onClick={onNewThread}>
          <SquarePenIcon />
        </Button>
      </div>
      <ul className="flex flex-col gap-1" aria-label={gt`Projects`}>
        {visible.map((project) => {
          const totals = project.memberProjectRefs.reduce(
            (sum, ref) => {
              const count = counts.get(`${ref.environmentId}:${ref.projectId}`);
              return {
                live: sum.live + (count?.live ?? 0),
                complete: sum.complete + (count?.complete ?? 0),
              };
            },
            { live: 0, complete: 0 },
          );
          return (
            <li
              key={project.projectKey}
              className={
                openLesson ? "flex items-center [&>button:first-child]:min-w-0" : undefined
              }
            >
              <button
                type="button"
                onClick={() => onSelect(project)}
                className="flex w-full cursor-pointer items-center gap-3 rounded-md px-2.5 py-3 text-left text-sidebar-foreground outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <ProjectFavicon
                  project={project}
                  fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
                  className="size-5 shrink-0"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{project.displayName}</span>
                  {totals.live > 0 || totals.complete > 0 ? (
                    <span className="mt-1 flex gap-3 text-xs">
                      {totals.live > 0 ? (
                        <span className="text-info">{gt`${{ count: totals.live }} live`}</span>
                      ) : null}
                      {totals.complete > 0 ? (
                        <span className="text-success">
                          {gt`${{ count: totals.complete }} complete`}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </span>
                <ChevronRightIcon aria-hidden className="size-4 text-sidebar-muted-foreground" />
              </button>
              {openLesson && project.environmentPresence === "local-only" ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={opening !== null}
                  aria-label={gt`Open lessons for ${{ subject: project.displayName }}`}
                  onClick={async () => {
                    setOpening(project.projectKey);
                    const opened = await openLesson(project.workspaceRoot).catch(() => false);
                    setOpening(null);
                    if (!opened) {
                      toastManager.add({
                        type: "error",
                        title: gt`Could not open lessons`,
                        description: gt`Check that this subject is in T3 Learn and the desktop build includes LearnHarness.`,
                      });
                    }
                  }}
                >
                  {opening === project.projectKey ? gt`Opening…` : gt`Lessons`}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {visible.length === 0 ? (
        <p className="px-2.5 py-3 text-sm text-sidebar-muted-foreground">{gt`No projects found`}</p>
      ) : null}
    </div>
  );
}
