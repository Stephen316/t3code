import { useAtomValue } from "@effect/atom-react";
import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { Maximize2Icon, XIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";

import { useChatGridStore } from "../../chatGridStore";
import { ComposerHandleContext } from "../../composerHandleContext";
import { resolveShortcutCommand } from "../../keybindings";
import type { SideChatParentPanel } from "../../lib/sideChatPane";
import { isTerminalFocused } from "../../lib/terminalFocus";
import { useVisibleThreadShells } from "../../state/entities";
import { useThreadPopout } from "../../threadPopoutStore";
import { PoppedOutThreadState } from "../ThreadPopoutHost";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { buildThreadRouteParams } from "../../threadRoutes";
import ChatView from "../ChatView";
import { BackgroundThreadContext } from "./backgroundThread";

const PICKER_LIMIT = 60;

/** Toggles the 2x2 chat grid on its shortcut, wherever focus is outside a terminal. */
export function ChatGridShortcut() {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window keydown listener for the chat grid shortcut
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      if (event.target instanceof HTMLElement && event.target.closest("[data-keybinding-capture]"))
        return;
      const command = resolveShortcutCommand(event, keybindings, {
        context: { terminalFocus: isTerminalFocused() },
      });
      if (command !== "chatGrid.toggle") return;
      event.preventDefault();
      event.stopPropagation();
      useChatGridStore.getState().toggle();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [keybindings]);
  return null;
}

/** The routed thread top-left, and three chats of the user's choosing in the other quarters. */
export function ChatGrid({
  primary,
  primaryRef,
}: {
  readonly primary: ReactNode;
  readonly primaryRef: ScopedThreadRef | null;
}) {
  const slots = useChatGridStore((store) => store.slots);
  const primaryKey = primaryRef === null ? null : scopedThreadKey(primaryRef);
  return (
    <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-px bg-border">
      <div className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-background">{primary}</div>
      {([0, 1, 2] as const).map((index) => (
        <GridPane
          key={index}
          index={index}
          threadKey={slots[index] === primaryKey ? null : slots[index]}
          excludedKeys={[primaryKey, ...slots.filter((_, i) => i !== index)]}
        />
      ))}
    </div>
  );
}

function GridPane({
  index,
  threadKey,
  excludedKeys,
}: {
  readonly index: 0 | 1 | 2;
  readonly threadKey: string | null;
  readonly excludedKeys: ReadonlyArray<string | null>;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const setSlot = useChatGridStore((store) => store.setSlot);
  const shells = useVisibleThreadShells();
  const choices = shells
    .filter((s) => s.archivedAt === null && s.lineage.sideChat !== true)
    .map((s) => ({ key: scopedThreadKey({ environmentId: s.environmentId, threadId: s.id }), s }))
    .filter(({ key }) => key === threadKey || !excludedKeys.includes(key))
    .toSorted((a, b) => b.s.updatedAt.localeCompare(a.s.updatedAt));
  // A saved grid slot must respect the same tag filter as the main window.
  const selected = choices.find((choice) => choice.key === threadKey);
  const threadRef = selected ? parseScopedThreadKey(selected.key) : null;
  const poppedOut = useThreadPopout(threadRef) !== undefined;
  const options = choices.slice(0, PICKER_LIMIT);
  if (selected && !options.includes(selected)) options.push(selected);
  const openFull = () => {
    if (threadRef === null) return;
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(threadRef) });
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-background">
      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border px-2 text-xs">
        <select
          aria-label={gt`Chat in this pane`}
          className="min-w-0 flex-1 truncate bg-transparent text-foreground outline-none"
          value={selected?.key ?? ""}
          onChange={(event) => setSlot(index, event.target.value || null)}
        >
          <option value="">{gt`Choose a chat…`}</option>
          {options.map(({ key, s }) => (
            <option key={key} value={key}>
              {s.title || gt`Untitled`}
            </option>
          ))}
        </select>
        {threadRef !== null ? (
          <>
            <button
              type="button"
              className="rounded p-1 text-muted-foreground hover:text-foreground"
              aria-label={gt`Open as the main chat`}
              onClick={openFull}
            >
              <Maximize2Icon className="size-3.5" />
            </button>
            <button
              type="button"
              className="rounded p-1 text-muted-foreground hover:text-foreground"
              aria-label={gt`Clear this pane`}
              onClick={() => setSlot(index, null)}
            >
              <XIcon className="size-3.5" />
            </button>
          </>
        ) : null}
      </div>
      {threadRef !== null && poppedOut ? (
        <PoppedOutThreadState threadRef={threadRef} />
      ) : threadRef !== null ? (
        <EmbeddedGridChat threadRef={threadRef} onOpenFull={openFull} />
      ) : (
        <p className="m-auto p-3 text-xs text-muted-foreground">{gt`Pick a chat to show here.`}</p>
      )}
    </div>
  );
}

function EmbeddedGridChat({
  threadRef,
  onOpenFull,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly onOpenFull: () => void;
}) {
  // Diffs and the terminal drawer belong to a full thread view, so both open it.
  const panel: SideChatParentPanel = {
    hostRef: threadRef,
    openToolDiff: onOpenFull,
    runShellCommand: onOpenFull,
  };
  return (
    // The attribute is how the embedded chat knows the keyboard is meant for it.
    <div data-side-chat-pane className="flex min-h-0 flex-1 flex-col">
      <BackgroundThreadContext value>
        <ComposerHandleContext value={null}>
          <ChatView
            key={scopedThreadKey(threadRef)}
            environmentId={threadRef.environmentId}
            threadId={threadRef.threadId}
            routeKind="server"
            embedded={panel}
          />
        </ComposerHandleContext>
      </BackgroundThreadContext>
    </div>
  );
}
