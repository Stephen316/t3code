import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { useGT } from "gt-react";
import { ChevronRightIcon, FolderPlusIcon, SearchIcon, SquarePenIcon } from "lucide-react";
import { useState, type MouseEvent } from "react";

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
  const [query, setQuery] = useState("");
  const visible = projects.filter((project) =>
    project.displayName.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-8 items-center gap-2 px-2.5">
        <SearchIcon aria-hidden className="size-4 shrink-0 text-sidebar-muted-foreground" />
        <SidebarInput
          nativeInput
          type="search"
          aria-label={gt("Search projects")}
          placeholder={gt("Search projects")}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={gt("Add project")}
          onClick={onAddProject}
        >
          <FolderPlusIcon />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={gt("New thread")} onClick={onNewThread}>
          <SquarePenIcon />
        </Button>
      </div>
      <ul className="flex flex-col gap-1" aria-label={gt("Projects")}>
        {visible.map((project) => {
          return (
            <li key={project.projectKey}>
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
                </span>
                <ChevronRightIcon aria-hidden className="size-4 text-sidebar-muted-foreground" />
              </button>
            </li>
          );
        })}
      </ul>
      {visible.length === 0 ? (
        <p className="px-2.5 py-3 text-sm text-sidebar-muted-foreground">
          {gt("No projects found")}
        </p>
      ) : null}
    </div>
  );
}
