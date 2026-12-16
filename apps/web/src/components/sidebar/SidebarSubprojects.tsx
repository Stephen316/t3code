import { randomUUID } from "../../lib/utils";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { readLocalApi } from "../../localApi";
import { contextMenuSourceOf, openContextMenuFromKeyboard } from "../../contextMenuSource";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";
import { Fragment, useState, type ReactNode } from "react";
import { useGT } from "gt-react";
import { FolderPlusIcon, SquarePenIcon } from "lucide-react";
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

type ChangeSubprojects = (
  change: (groups: readonly SidebarSubproject[]) => readonly SidebarSubproject[],
) => void;

export function SidebarSubprojectControls({
  editing,
  onClose,
  groups,
  onChange,
  createFolder,
}: {
  createFolder?: (name: string) => Promise<NonNullable<SidebarSubproject["folder"]>>;
  editing?: SidebarSubproject;
  onClose?: () => void;
  groups: readonly SidebarSubproject[];
  onChange: ChangeSubprojects;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(Boolean(editing));
  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) onClose?.();
  }
  const editingId = editing?.id ?? null;
  const [name, setName] = useState(editing?.name ?? "");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const duplicate = groups.some(
    (group) =>
      group.id !== editingId && group.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase(),
  );
  return (
    <>
      <Dialog open={open} onOpenChange={changeOpen}>
        {editing ? null : (
          <div className="px-2 py-1">
            <DialogTrigger
              render={<Button variant="ghost" size="sm" />}
              onClick={() => {
                setFailure("");
                setName("");
              }}
            >
              <FolderPlusIcon />
              {gt`New subproject`}
            </DialogTrigger>
          </div>
        )}
        <DialogPopup>
          <form
            className="flex min-h-0 flex-col"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!name.trim() || duplicate || saving) return;
              setSaving(true);
              setFailure("");
              let folder: SidebarSubproject["folder"];
              try {
                if (editingId === null && createFolder) folder = await createFolder(name.trim());
              } catch (error) {
                setFailure(error instanceof Error ? error.message : gt`Could not create folder`);
                setSaving(false);
                return;
              }
              setSaving(false);
              const id = editingId ?? randomUUID();
              onChange((current) =>
                editingId === null
                  ? [
                      ...current,
                      { id, name: name.trim(), threadKeys: [], ...(folder ? { folder } : {}) },
                    ]
                  : current.map((group) =>
                      group.id === id ? { ...group, name: name.trim() } : group,
                    ),
              );
              changeOpen(false);
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {editingId === null ? gt`New subproject` : gt`Rename subproject`}
              </DialogTitle>
              <DialogDescription>
                {gt`Group related chats within this project. Saved on this device.`}
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <Input
                autoFocus
                aria-label={gt`Subproject name`}
                value={name}
                onChange={(event) => setName(event.currentTarget.value)}
                aria-invalid={duplicate}
              />
              {failure ? <p role="alert">{failure}</p> : null}
              {duplicate ? (
                <p role="alert" className="mt-2 text-sm text-destructive">
                  {gt`A subproject with this name already exists.`}
                </p>
              ) : null}
            </DialogPanel>
            <DialogFooter>
              <Button variant="ghost" onClick={() => changeOpen(false)}>
                {gt`Cancel`}
              </Button>
              <Button type="submit" disabled={!name.trim() || duplicate || saving}>
                {gt`Save`}
              </Button>
            </DialogFooter>
          </form>
        </DialogPopup>
      </Dialog>
    </>
  );
}

function SubprojectHeading({
  id,
  name,
  projectKey,
  onNewThread,
  onAction,
}: {
  onAction: (id: string, action: "edit" | "delete") => void;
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
      onKeyDown={id === "ungrouped" ? undefined : openContextMenuFromKeyboard}
      onContextMenu={
        id === "ungrouped"
          ? undefined
          : async (event) => {
              event.preventDefault();
              event.stopPropagation();
              const api = readLocalApi();
              if (!api) return;
              const position = { x: event.clientX, y: event.clientY };
              const source = contextMenuSourceOf(event);
              const result = await settlePromise(() =>
                api.contextMenu.show(
                  [
                    { id: "edit", label: gt`Edit` },
                    { id: "delete", label: gt`Delete`, destructive: true },
                  ],
                  position,
                  source,
                ),
              );
              if (
                result._tag === "Success" &&
                (result.value === "edit" || result.value === "delete")
              ) {
                onAction(id, result.value);
              }
            }
      }
      className={cn(
        "mt-5 flex list-none items-center gap-1 border-b border-sidebar-border px-2.5 py-2 text-sm font-semibold text-sidebar-foreground",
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
          label={gt`New thread in ${{ project: name }}`}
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
  onChange,
  rows,
  projectKey = "",
  projects = [],
  dragging = false,
  onNewThread,
}: {
  onNewThread?: ((id: string) => void) | undefined;
  groups: readonly SidebarSubproject[];
  onChange?: ChangeSubprojects;
  rows: readonly { key: string; anchor?: string; node: ReactNode }[];
  projectKey?: string;
  projects?: readonly { key: string; name: string }[];
  dragging?: boolean;
}) {
  const gt = useGT();
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = groups.find((group) => group.id === editingId);
  const assigned = new Set(groups.flatMap((group) => group.threadKeys));
  const sections = [
    {
      id: "ungrouped",
      name: gt`Chats`,
      rows: rows.filter((row) => !assigned.has(row.anchor ?? row.key)),
    },
    ...groups.map((group) => ({
      ...group,
      rows: rows.filter((row) => group.threadKeys.includes(row.anchor ?? row.key)),
    })),
  ];
  return (
    <>
      {editing && onChange ? (
        <SidebarSubprojectControls
          editing={editing}
          groups={groups}
          onChange={onChange}
          onClose={() => setEditingId(null)}
        />
      ) : null}
      {sections.map((section) => (
        <Fragment key={section.id}>
          <SubprojectHeading
            id={section.id}
            name={section.name}
            projectKey={projectKey}
            onNewThread={onNewThread}
            onAction={(id, action) => {
              if (action === "edit") setEditingId(id);
              else onChange?.((current) => current.filter((group) => group.id !== id));
            }}
          />
          {section.rows.length > 0 ? (
            section.rows.map((row) => <Fragment key={row.key}>{row.node}</Fragment>)
          ) : (
            <li className="list-none px-2.5 py-2 text-xs text-sidebar-muted-foreground">
              {gt`Drag a chat here.`}
            </li>
          )}
        </Fragment>
      ))}
      {dragging ? (
        <>
          <SubprojectProjectTarget projectKey={projectKey} name={gt`Move to end`} />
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
