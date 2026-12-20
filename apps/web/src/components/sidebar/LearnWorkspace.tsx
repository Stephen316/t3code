import { useAtomValue } from "@effect/atom-react";
import { useLocation } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import { isSidebarUtilityPage } from "./mainAppLocation";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { workspaceProjectsAtom } from "../../state/appWorkspace";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { Button } from "../ui/button";

export function LearnWorkspace({ children }: { children: ReactNode }) {
  const gt = useGT();
  const settings = useLocation({
    select: ({ pathname }) =>
      isSidebarUtilityPage(pathname) ||
      pathname.startsWith("/settings") ||
      pathname.startsWith("/usage"),
  });
  const primary = usePrimaryEnvironmentId();
  const subjects = useAtomValue(workspaceProjectsAtom).filter((p) => p.environmentId === primary);
  const [selected, select] = useLocalStorage("t3code:learn-subject", "", Schema.String);
  const root =
    subjects.find((p) => p.workspaceRoot === selected)?.workspaceRoot ?? subjects[0]?.workspaceRoot;
  const [chat, setChat] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = window.desktopBridge?.openLearnSession;
  const visible = !!root && !!open && !chat && !settings;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- own the Electron child view only while its subject is visible
  useEffect(() => {
    if (!visible || !root || !open) return;
    let active = true;
    const fail = () => {
      if (active) {
        setChat(true);
        setFailed(true);
      }
    };
    void open(root).then((ok) => {
      if (!ok) fail();
    }, fail);
    return () => {
      active = false;
      void open("").catch(() => undefined);
    };
  }, [visible, root, open]);
  if (!open || !root || settings) return children;
  if (chat)
    return (
      <>
        <div className="px-3 py-1 text-xs text-muted-foreground">
          {failed && <p role="alert">{gt`LearnHarness couldn’t start for this subject.`}</p>}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setFailed(false);
              setChat(false);
            }}
          >{gt`Open LearnHarness`}</Button>
        </div>
        {children}
      </>
    );
  return (
    <>
      <div data-learn-slot="" className="min-h-0 flex-1 bg-sidebar" />
      {createPortal(
        <div
          data-learn-canvas=""
          className="fixed inset-y-0 right-0 z-30 bg-background text-foreground"
          style={{ left: "var(--sidebar-width, 18rem)" }}
        >
          <div className="drag-region flex h-[var(--workspace-topbar-height)] items-center gap-2 px-3 text-sm">
            <select
              aria-label={gt`Subject`}
              className="min-w-0 max-w-[40vw] truncate bg-transparent text-muted-foreground [-webkit-app-region:no-drag]"
              value={root}
              onChange={(event) => select(event.currentTarget.value)}
            >
              {subjects.map((p) => (
                <option key={p.id} value={p.workspaceRoot}>
                  {p.title}
                </option>
              ))}
            </select>
            <Button
              className="ml-auto [-webkit-app-region:no-drag]"
              size="sm"
              variant="ghost"
              onClick={() => setChat(true)}
            >{gt`Subject chats`}</Button>
          </div>
          <progress
            aria-label={gt`Opening lessons…`}
            className="mx-auto mt-[32vh] block h-1 w-32 accent-primary"
          />
        </div>,
        document.body,
      )}
    </>
  );
}
