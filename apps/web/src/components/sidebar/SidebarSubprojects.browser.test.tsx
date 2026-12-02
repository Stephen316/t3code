import { readLocalApi } from "../../localApi";
import { SidebarProvider } from "../ui/sidebar";
import { removeLocalStorageItem } from "../../hooks/useLocalStorage";
import { DndContext, useSensor, useSensors, pointerWithin, type DragEndEvent } from "@dnd-kit/core";
import { SidebarPointerSensor } from "../Sidebar.pointer";
import "~/index.css";
import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { act, render } from "../../../test/render";
import { useSidebarSubprojects, type SidebarSubproject } from "../../hooks/useSidebarSubprojects";
import { SidebarSubprojectChats, SidebarSubprojectControls } from "./SidebarSubprojects";

vi.mock("../../localApi", () => ({ readLocalApi: vi.fn() }));

function Harness() {
  const [groups, setGroups] = useState<readonly SidebarSubproject[]>([
    { id: "chem", name: "Chemistry", threadKeys: ["chat"] },
  ]);
  return (
    <>
      <SidebarSubprojectControls groups={groups} onChange={(change) => setGroups(change)} />
      <ul>
        <SidebarSubprojectChats
          onChange={setGroups}
          groups={groups}
          rows={[{ key: "chat", node: <li key="chat">Find Chemistry Files</li> }]}
        />
      </ul>
    </>
  );
}

it("groups chats under a heading and preserves chats when removing the subproject", async () => {
  await using screen = await render(<Harness />);
  await expect.element(screen.getByRole("heading", { name: "Chemistry" })).toBeVisible();
  const show = vi.fn().mockResolvedValueOnce("edit").mockResolvedValueOnce("delete");
  vi.mocked(readLocalApi).mockReturnValue({ contextMenu: { show } } as unknown as NonNullable<
    ReturnType<typeof readLocalApi>
  >);
  await expect.element(screen.getByText("Manage subprojects")).not.toBeInTheDocument();
  await screen.getByRole("button", { name: "Chemistry", exact: true }).click({ button: "right" });
  expect(show.mock.calls[0]?.[0]).toEqual([
    { id: "edit", label: "Edit" },
    { id: "delete", label: "Delete", destructive: true },
  ]);
  await screen.getByRole("textbox", { name: "Subproject name" }).fill("Lab");
  await screen.getByRole("button", { name: "Save", exact: true }).click();
  await screen.getByRole("button", { name: "Lab", exact: true }).click({ button: "right" });
  await expect.element(screen.getByRole("heading", { name: "Lab" })).not.toBeInTheDocument();
  await expect.element(screen.getByText("Find Chemistry Files")).toBeVisible();
});

it("creates a named subproject through the dialog", async () => {
  await using screen = await render(<Harness />);
  await screen.getByRole("button", { name: "New subproject", exact: true }).click();
  await screen.getByRole("textbox", { name: "Subproject name" }).fill("Physics");
  await screen.getByRole("button", { name: "Save", exact: true }).click();
  await expect.element(screen.getByRole("heading", { name: "Physics" })).toBeVisible();
});

function DragHarness({ onDrop }: { onDrop: (event: DragEndEvent) => void }) {
  const [dragging, setDragging] = useState(false);
  const sensors = useSensors(
    useSensor(SidebarPointerSensor, { distance: 4, onAttach: () => {}, onFinish: () => {} }),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={() => setDragging(true)}
      onDragEnd={(event) => {
        setDragging(false);
        onDrop(event);
      }}
    >
      <ul>
        <SidebarSubprojectChats
          groups={[
            { id: "chem", name: "Chemistry", threadKeys: [] },
            { id: "phys", name: "Physics", threadKeys: [] },
          ]}
          rows={[]}
          projectKey="college"
          projects={[{ key: "personal", name: "Personal" }]}
          dragging={dragging}
        />
      </ul>
    </DndContext>
  );
}

it("uses the existing sidebar pointer sensor to drag headings to another subproject or project", async () => {
  const onDrop = vi.fn();
  await using screen = await render(<DragHarness onDrop={onDrop} />);
  const source = screen.getByRole("button", { name: "Chemistry", exact: true });
  const pointer = (type: string, x: number, y: number) =>
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: x,
      clientY: y,
    });
  using _release = {
    [Symbol.dispose]: () => document.dispatchEvent(pointer("pointerup", -100, 0)),
  };
  const start = source.element().getBoundingClientRect();
  await act(() => {
    source.element().dispatchEvent(pointer("pointerdown", start.x + 10, start.y + 5));
    document.dispatchEvent(pointer("pointermove", start.x + 20, start.y + 5));
  });
  const target = screen.getByRole("heading", { name: "Physics" }).element().getBoundingClientRect();
  await act(() => document.dispatchEvent(pointer("pointermove", target.x + 10, target.y + 5)));
  await act(() => document.dispatchEvent(pointer("pointerup", target.x + 10, target.y + 5)));
  expect(onDrop.mock.calls[0]![0].active.data.current).toMatchObject({
    kind: "subproject",
    projectKey: "college",
    subprojectId: "chem",
  });
  expect(onDrop.mock.calls[0]![0].over?.data.current).toMatchObject({
    kind: "subproject-target",
    projectKey: "college",
    subprojectId: "phys",
  });
  await act(() => {
    source.element().dispatchEvent(pointer("pointerdown", start.x + 10, start.y + 5));
    document.dispatchEvent(pointer("pointermove", start.x + 20, start.y + 5));
  });
  const projectTarget = screen
    .getByText("Personal", { exact: true })
    .element()
    .getBoundingClientRect();
  await act(() =>
    document.dispatchEvent(pointer("pointermove", projectTarget.x + 10, projectTarget.y + 5)),
  );
  await act(() =>
    document.dispatchEvent(pointer("pointerup", projectTarget.x + 10, projectTarget.y + 5)),
  );
  expect(onDrop.mock.calls[1]![0].over?.data.current).toMatchObject({
    kind: "subproject-target",
    projectKey: "personal",
  });
});

function PersistenceHarness() {
  const state = useSidebarSubprojects();
  return (
    <>
      <button
        onClick={() =>
          state.update("college", () => [
            { id: "chem", name: "Chemistry", threadKeys: ["host:chat"] },
          ])
        }
      >
        Seed group
      </button>
      <button onClick={() => state.move("college", "chem", "personal")}>Test move</button>
      <button onClick={() => state.update("personal", () => [])}>Remove group</button>
      <output aria-label="Saved groups">{JSON.stringify(state.byProject)}</output>
      <output aria-label="Saved owners">{JSON.stringify(state.threadOwners)}</output>
    </>
  );
}

it("retains moved groups and chat ownership after remounting and removing a heading", async () => {
  removeLocalStorageItem("t3code:sidebar-subprojects:v1");
  removeLocalStorageItem("t3code:sidebar-thread-projects:v1");
  using _cleanup = {
    [Symbol.dispose]: () => {
      removeLocalStorageItem("t3code:sidebar-subprojects:v1");
      removeLocalStorageItem("t3code:sidebar-thread-projects:v1");
    },
  };
  await using screen = await render(<PersistenceHarness />);
  await screen.getByRole("button", { name: "Seed group" }).click();
  await screen.getByRole("button", { name: "Test move" }).click();
  expect(JSON.parse(screen.getByLabelText("Saved owners").element().textContent!)).toEqual({
    "host:chat": "personal",
  });
  await screen.rerender(<div />);
  await screen.rerender(<PersistenceHarness />);
  expect(
    JSON.parse(screen.getByLabelText("Saved groups").element().textContent!).personal[0].id,
  ).toBe("chem");
  await screen.getByRole("button", { name: "Remove group" }).click();
  expect(JSON.parse(screen.getByLabelText("Saved owners").element().textContent!)).toEqual({
    "host:chat": "personal",
  });
});

it("reuses the sidebar new-thread button beside a subproject heading", async () => {
  const onNewThread = vi.fn();
  await using screen = await render(
    <SidebarProvider>
      <ul>
        <SidebarSubprojectChats
          groups={[{ id: "chem", name: "Chemistry", threadKeys: [] }]}
          rows={[]}
          onNewThread={onNewThread}
        />
      </ul>
    </SidebarProvider>,
  );
  await screen.getByRole("button", { name: "New thread in Chemistry" }).click();
  expect(onNewThread).toHaveBeenCalledWith("chem");
});
