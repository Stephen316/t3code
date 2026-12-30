import { randomUUID } from "../../lib/utils";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { type RoadmapItem, type ThreadRoadmap } from "@t3tools/contracts/orchestrationV2";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  CircleDotIcon,
  CircleIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";

export function RoadmapCard({
  threadRef,
  roadmap,
}: {
  threadRef: ScopedThreadRef;
  roadmap: ThreadRoadmap | null;
}) {
  const gt = useGT();
  const { environmentId, threadId } = threadRef;
  const writable = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const update = useAtomCommand(threadEnvironment.updateMetadata, "roadmap update");
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<{
    index: number;
    revision: ThreadRoadmap["revision"] | null;
  } | null>(null);
  const items = roadmap?.items ?? [];
  const revision = roadmap?.revision ?? null;
  const current = items.findIndex((item) => item.proof === null);
  const done = items.filter((item) => item.proof !== null).length;
  const stale = editor !== null && editor.revision !== revision;
  const save = async (next: readonly RoadmapItem[]) => {
    if (!writable || busy || stale) return;
    setBusy(true);
    const result = await update({
      environmentId,
      input: { threadId, roadmap: { items: next, expectedRevision: revision } },
    }).finally(() => setBusy(false));
    if (result._tag === "Success") setEditor(null);
  };
  const selected = editor && items[editor.index];
  const move = (offset: number) => {
    if (!editor || !selected) return;
    const next = [...items];
    next.splice(editor.index, 1);
    next.splice(editor.index + offset, 0, selected);
    void save(next);
  };
  return (
    <section aria-label={gt`Roadmap`} className="dropdown-glass min-w-0 rounded-2xl p-2 text-xs">
      <div className="flex items-center gap-2 px-1">
        <h3 className="font-medium">{gt`Roadmap`}</h3>
        <span className="flex-1 text-muted-foreground tabular-nums">
          {done}/{items.length}
        </span>
        {writable && (
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt`Add milestone`}
            disabled={busy || editor !== null}
            onClick={() => setEditor({ index: items.length, revision })}
          >
            <PlusIcon />
          </Button>
        )}
      </div>
      <div data-roadmap-items="">
        {editor ? (
          <form
            key={editor.index}
            className="mt-2 grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const title = String(data.get("title") ?? "").trim();
              const criteria = String(data.get("criteria") ?? "").trim();
              if (!title) return;
              const next = [...items];
              next[editor.index] = {
                id: selected?.id ?? randomUUID(),
                title,
                criteria,
                proof:
                  selected?.title === title && selected.criteria === criteria
                    ? selected.proof
                    : null,
              };
              void save(next);
            }}
          >
            <label className="grid gap-1">
              <span className="flex justify-between gap-2">
                <span>{gt`Milestone`}</span>
                <span className="text-muted-foreground">{gt`Maximum ${{ count: 50 }} characters`}</span>
              </span>
              <Input
                size="compact"
                name="title"
                required
                pattern=".*\S.*"
                maxLength={50}
                aria-label={gt`Milestone`}
                placeholder={gt`Milestone`}
                defaultValue={selected?.title}
              />
            </label>
            <label className="grid gap-1">
              <span className="flex justify-between gap-2">
                <span>{gt`Done when`}</span>
                <span className="text-muted-foreground">{gt`Maximum ${{ count: 500 }} characters`}</span>
              </span>
              <Textarea
                size="sm"
                rows={3}
                name="criteria"
                maxLength={500}
                aria-label={gt`Done when`}
                placeholder={gt`Done when`}
                defaultValue={selected?.criteria}
              />
            </label>
            {stale && <p role="alert">{gt`Roadmap changed. Cancel and reopen to edit.`}</p>}
            <div className="flex flex-wrap items-center gap-1">
              {selected && (
                <>
                  <Button
                    type="button"
                    size="icon-micro"
                    variant="ghost-muted"
                    aria-label={gt`Move up`}
                    disabled={busy || stale || editor.index === 0}
                    onClick={() => move(-1)}
                  >
                    <ArrowUpIcon />
                  </Button>
                  <Button
                    type="button"
                    size="icon-micro"
                    variant="ghost-muted"
                    aria-label={gt`Move down`}
                    disabled={busy || stale || editor.index === items.length - 1}
                    onClick={() => move(1)}
                  >
                    <ArrowDownIcon />
                  </Button>
                  <Button
                    type="button"
                    size="icon-micro"
                    variant="ghost-muted"
                    aria-label={gt`Delete milestone`}
                    disabled={busy || stale}
                    onClick={() => void save(items.filter((_, index) => index !== editor.index))}
                  >
                    <Trash2Icon />
                  </Button>
                </>
              )}
              <span className="flex-1" />
              <Button
                type="button"
                size="micro"
                variant="ghost-muted"
                disabled={busy}
                onClick={() => setEditor(null)}
              >{gt`Cancel`}</Button>
              <Button type="submit" size="micro" disabled={busy || stale}>{gt`Save`}</Button>
            </div>
          </form>
        ) : (
          <ol>
            {items.map((item, index) => {
              const Icon = item.proof ? CheckIcon : current === index ? CircleDotIcon : CircleIcon;
              return (
                <li key={item.id} className="mt-1 flex items-start gap-1">
                  <Button
                    size="icon-micro"
                    variant="ghost-muted"
                    role="checkbox"
                    aria-checked={!!item.proof}
                    aria-label={item.title}
                    disabled={!writable || busy}
                    onClick={() =>
                      void save(
                        items.map((entry) =>
                          entry === item
                            ? { ...entry, proof: item.proof ? null : gt`Completed manually` }
                            : entry,
                        ),
                      )
                    }
                  >
                    <Icon
                      className={
                        item.proof
                          ? "text-success-foreground"
                          : current === index
                            ? "text-foreground"
                            : "text-muted-foreground"
                      }
                    />
                  </Button>
                  <div className="min-w-0 flex-1 py-0.5 wrap-anywhere">
                    <button
                      type="button"
                      className="block w-full text-left enabled:hover:underline"
                      aria-current={index === current ? "step" : undefined}
                      disabled={!writable || busy}
                      onClick={() => setEditor({ index, revision })}
                    >
                      {item.title}
                    </button>
                    {item.criteria && (
                      <details className="text-muted-foreground">
                        <summary className="cursor-pointer">{gt`Done when`}</summary>
                        <p className="whitespace-pre-wrap">{item.criteria}</p>
                      </details>
                    )}
                    {item.proof && (
                      <details className="text-muted-foreground">
                        <summary className="cursor-pointer">{gt`Proof`}</summary>
                        {item.proof}
                      </details>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
