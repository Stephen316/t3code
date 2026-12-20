import { useAtomValue } from "@effect/atom-react";
import { useNavigate, useLocation } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { SettingsIcon } from "lucide-react";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { setAppWorkspace, workspaceProjectsAtom } from "../../state/appWorkspace";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { Button } from "../ui/button";

function showWorkspace(node: HTMLDialogElement | null) {
  if (!node) return;
  node.showModal();
  return () => node.close();
}

export function LearnWorkspace() {
  const gt = useGT();
  const navigate = useNavigate();
  const settings = useLocation({ select: (l) => l.pathname.startsWith("/settings") });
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
  if (!open || !root || settings) return null;
  if (chat)
    return (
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
    );
  return createPortal(
    <dialog
      ref={showWorkspace}
      onCancel={(event) => {
        event.preventDefault();
        setChat(true);
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-background p-0 text-foreground"
    >
      <header
        style={{
          background: "var(--toolbar-background)",
          paddingLeft: "calc(var(--workspace-controls-left, 0px) + 12px)",
        }}
        className="flex h-[44px] items-center gap-3 border-b px-3 text-sm [-webkit-app-region:drag] [&>*]:[-webkit-app-region:no-drag]"
      >
        <select
          aria-label={gt`Switch between T3 Code and T3 Learn`}
          value="learn"
          className="bg-transparent font-medium"
          onChange={() => {
            setAppWorkspace("code");
            void navigate({ to: "/" });
          }}
        >
          {/* oxlint-disable-next-line t3code/no-untranslated-copy -- product name */}
          <option value="learn">T3 Learn</option>
          <option value="code">T3 Code</option>
        </select>
        <select
          aria-label={gt`Subject`}
          className="min-w-0 max-w-[40vw] truncate bg-transparent text-muted-foreground"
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
          className="ml-auto"
          size="sm"
          variant="ghost"
          onClick={() => setChat(true)}
        >{gt`Subject chats`}</Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={gt`Appearance`}
          onClick={() => void navigate({ to: "/settings/appearance" })}
        >
          <SettingsIcon className="size-4" />
        </Button>
      </header>
      <progress
        aria-label={gt`Opening lessons…`}
        className="mx-auto mt-[32vh] block h-1 w-32 accent-primary"
      />
    </dialog>,
    document.body,
  );
}
