import { SidebarHeaderIconButton } from "./SidebarThreadHeader";
import { Fragment, useState, type ReactNode } from "react";
import { useGT } from "gt-react";
import { FolderPlusIcon, PencilIcon, TrashIcon, SquarePenIcon } from "lucide-react";
import type { SidebarSubproject } from "../../hooks/useSidebarSubprojects";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import {
  Dialog,
  DialogTrigger,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogPanel,
  DialogFooter,
} from "../ui/dialog";

export function SidebarSubprojectControls({
  groups,
  onChange,
}: {
  groups: readonly SidebarSubproject[];
  onChange: (
    change: (groups: readonly SidebarSubproject[]) => readonly SidebarSubproject[],
  ) => void;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const duplicate = groups.some(
    (group) =>
      group.id !== editingId && group.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase(),
  );
  return (
    <div className="px-2 py-1">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger
          render={<Button variant="ghost" size="sm" />}
          onClick={() => {
            setEditingId(null);
            setName("");
          }}
        >
          <FolderPlusIcon />
          {gt("New subproject")}
        </DialogTrigger>
        <DialogPopup>
          <form
            className="flex min-h-0 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim() || duplicate) return;
              const id = editingId ?? crypto.randomUUID();
              onChange((current) =>
                editingId === null
                  ? [...current, { id, name: name.trim(), threadKeys: [] }]
                  : current.map((group) =>
                      group.id === id ? { ...group, name: name.trim() } : group,
                    ),
              );
              setOpen(false);
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {editingId === null ? gt("New subproject") : gt("Rename subproject")}
              </DialogTitle>
              <DialogDescription>
                {gt("Group related chats within this project. Saved on this device.")}
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <Input
                autoFocus
                aria-label={gt("Subproject name")}
                value={name}
                onChange={(event) => setName(event.currentTarget.value)}
                aria-invalid={duplicate}
              />
              {duplicate ? (
                <p role="alert" className="mt-2 text-sm text-destructive">
                  {gt("A subproject with this name already exists.")}
                </p>
              ) : null}
            </DialogPanel>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                {gt("Cancel")}
              </Button>
              <Button type="submit" disabled={!name.trim() || duplicate}>
                {gt("Save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
      {groups.length > 0 ? (
        <details>
          <summary className="cursor-pointer py-2 text-xs text-sidebar-muted-foreground">
            {gt("Manage subprojects")}
          </summary>
          <div className="flex flex-col gap-1">
            {groups.map((group) => (
              <div key={group.id} className="flex items-center gap-1">
                <span className="min-w-0 flex-1 truncate text-xs text-sidebar-muted-foreground">
                  {group.name}
                </span>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={gt("Rename {name}", { name: group.name })}
                  onClick={() => {
                    setEditingId(group.id);
                    setName(group.name);
                    setOpen(true);
                  }}
                >
                  <PencilIcon />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={gt("Remove {name} subproject; keep chats", { name: group.name })}
                  onClick={() =>
                    onChange((current) => current.filter((candidate) => candidate.id !== group.id))
                  }
                >
                  <TrashIcon />
                </Button>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

function SubprojectHeading({
  id,
  name,
  projectKey,
  onNewThread,
}: {
  onNewThread?: ((id: string) => void) | undefined;
  id: string;
  name: string;
  projectKey: string;
}) {
  const gt = useGT();
  const {
    setNodeRef: setDragNodeRef,
    transform,
    attributes,
    listeners,
    isDragging,
  } = useDraggable({
    id: `subproject:${id}`,
    disabled: id === "ungrouped",
    data: { kind: "subproject", projectKey, subprojectId: id },
  });
  const { setNodeRef: setDropNodeRef, isOver } = useDroppable({
    id: `subproject-target:${id}`,
    data: { kind: "subproject-target", projectKey, subprojectId: id === "ungrouped" ? null : id },
  });
  return (
    <li
      ref={setDropNodeRef}
      className={cn(
        "mt-3 flex list-none items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-sidebar-muted-foreground",
        isOver && "bg-sidebar-row-hover ring-1 ring-ring",
      )}
    >
      <h3
        className="min-w-0 flex-1"
        ref={setDragNodeRef}
        style={{ transform: CSS.Translate.toString(transform) }}
      >
        {id === "ungrouped" ? (
          name
        ) : (
          <button
            type="button"
            {...attributes}
            {...listeners}
            className={cn(
              "w-full cursor-grab touch-none truncate text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:cursor-grabbing",
              isDragging && "relative z-50 bg-sidebar",
            )}
          >
            {name}
          </button>
        )}
      </h3>
      {id !== "ungrouped" && onNewThread ? (
        <SidebarHeaderIconButton
          label={gt("New thread in {project}", { project: name })}
          onClick={() => onNewThread(id)}
        >
          <SquarePenIcon />
        </SidebarHeaderIconButton>
      ) : null}
    </li>
  );
}

function SubprojectProjectTarget({ projectKey, name }: { projectKey: string; name: string }) {
  const { setNodeRef, isOver } = useDroppable({
    id: `subproject-project:${projectKey}`,
    data: { kind: "subproject-target", projectKey, subprojectId: null },
  });
  return (
    <li
      ref={setNodeRef}
      className={cn(
        "list-none rounded-md border border-sidebar-border px-2.5 py-3 text-xs",
        isOver && "bg-sidebar-row-hover ring-1 ring-ring",
      )}
    >
      {name}
    </li>
  );
}

export function SidebarSubprojectChats({
  groups,
  rows,
  projectKey = "",
  projects = [],
  dragging = false,
  onNewThread,
}: {
  onNewThread?: ((id: string) => void) | undefined;
  groups: readonly SidebarSubproject[];
  rows: readonly { key: string; node: ReactNode }[];
  projectKey?: string;
  projects?: readonly { key: string; name: string }[];
  dragging?: boolean;
}) {
  const gt = useGT();
  const assigned = new Set(groups.flatMap((group) => group.threadKeys));
  const sections = [
    { id: "ungrouped", name: gt("Chats"), rows: rows.filter((row) => !assigned.has(row.key)) },
    ...groups.map((group) => ({
      ...group,
      rows: rows.filter((row) => group.threadKeys.includes(row.key)),
    })),
  ];
  return (
    <>
      {sections.map((section) => (
        <Fragment key={section.id}>
          <SubprojectHeading
            id={section.id}
            name={section.name}
            projectKey={projectKey}
            onNewThread={onNewThread}
          />
          {section.rows.length > 0 ? (
            section.rows.map((row) => <Fragment key={row.key}>{row.node}</Fragment>)
          ) : (
            <li className="list-none px-2.5 py-2 text-xs text-sidebar-muted-foreground">
              {gt("Drag a chat here.")}
            </li>
          )}
        </Fragment>
      ))}
      {dragging ? (
        <>
          <SubprojectProjectTarget projectKey={projectKey} name={gt("Move to end")} />
          {projects
            .filter((project) => project.key !== projectKey)
            .map((project) => (
              <SubprojectProjectTarget
                key={project.key}
                projectKey={project.key}
                name={project.name}
              />
            ))}
        </>
      ) : null}
    </>
  );
}
