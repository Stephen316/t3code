import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { LEARNING_FILE, type StudyMode } from "@t3tools/shared/learnWorkspace";
import { useGT } from "gt-react";
import { useEffect, useState } from "react";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { projectEnvironment } from "../../state/projects";
import { useStudyMode } from "./studyMode";
import { parsePlan, reviewQueue, type StudyPlan } from "./studyPlan";

interface Props {
  thread: string;
  environmentId: EnvironmentId;
  cwd: string;
  status: string | undefined;
  insert: (text: string) => void;
}

export function LearnControls(props: Props) {
  const gt = useGT();
  const [mode, setMode] = useStudyMode(props.thread);
  const [open, setOpen] = useState(false);
  const labels = { teach: gt`Teach`, practice: gt`Practice`, review: gt`Review` };
  return (
    <div className="mb-1 text-xs text-muted-foreground">
      {open && (
        <Progress
          key={JSON.stringify([props.cwd, props.status])}
          {...props}
          choose={(next, text) => {
            setMode(next);
            props.insert(text);
            setOpen(false);
          }}
        />
      )}
      <div className="flex items-center gap-1">
        {(["teach", "practice", "review"] as const).map((value) => (
          <button
            type="button"
            className="rounded-md px-2 py-1 hover:bg-accent aria-pressed:bg-accent aria-pressed:text-foreground"
            key={value}
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {labels[value]}
          </button>
        ))}
        <button
          type="button"
          className="ml-auto rounded-md px-2 py-1 hover:bg-accent aria-expanded:text-foreground"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >{gt`Progress`}</button>
      </div>
    </div>
  );
}

function Progress({
  environmentId,
  cwd,
  choose,
}: Props & { choose: (mode: StudyMode, text: string) => void }) {
  const gt = useGT();
  const [plan, setPlan] = useState<StudyPlan | "loading" | "missing" | "error">("loading");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- read the subject file from the active environment and cancel stale requests on navigation
  useEffect(() => {
    const controller = new AbortController();
    void executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.readFile({
        environmentId,
        input: { cwd, relativePath: LEARNING_FILE, allowMissing: true },
      }),
      { refresh: true, signal: controller.signal },
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result._tag !== "Success" || result.value.truncated) setPlan("error");
        else if (result.value.exists === false) setPlan("missing");
        else setPlan(parsePlan(result.value.contents) ?? "error");
      })
      .catch(() => {
        if (!controller.signal.aborted) setPlan("error");
      });
    return () => controller.abort();
  }, [environmentId, cwd]);
  const labels = { planned: gt`Planned`, learning: gt`Learning`, understood: gt`Understood` };
  const [today] = useState(() => new Date());
  const due =
    typeof plan === "string"
      ? []
      : reviewQueue(
          plan,
          new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
        );
  return (
    <section className="mb-2 max-h-[35vh] overflow-y-auto rounded-lg border bg-background p-3 text-sm">
      {plan === "loading" ? (
        gt`Loading progress…`
      ) : plan === "error" ? (
        gt`Couldn’t read learning.json. Check the file and reopen Progress.`
      ) : plan === "missing" ? (
        <button
          type="button"
          className="text-foreground hover:underline"
          onClick={() =>
            choose(
              "teach",
              gt`Help me set a learning goal and create a study plan for this subject.`,
            )
          }
        >{gt`Create a study plan in chat`}</button>
      ) : (
        <>
          <p className="font-medium text-foreground">{plan.goal}</p>
          {due.length > 0 && (
            <button
              type="button"
              className="py-2 text-foreground hover:underline"
              onClick={() => choose("review", gt`Quiz me on ${{ topic: due[0]?.title }}.`)}
            >
              {gt`Review due topics`} ({due.length})
            </button>
          )}
          {plan.topics.map((topic) => (
            <details key={topic.id} className="mt-2 border-t pt-2">
              <summary className="cursor-pointer text-foreground">
                {topic.title}{" "}
                <span className="ml-2 text-xs text-muted-foreground">{labels[topic.state]}</span>
              </summary>
              {topic.needs.length > 0 && (
                <p>
                  {gt`Prerequisites`} ·{" "}
                  {topic.needs
                    .map((id) => plan.topics.find((t) => t.id === id)?.title ?? id)
                    .join(", ")}
                </p>
              )}
              {topic.question && <p className="mt-2">{topic.question}</p>}
              {(topic.answer || topic.note) && (
                <details className="my-1">
                  <summary className="cursor-pointer">{gt`Show explanation`}</summary>
                  <p>{topic.answer}</p>
                  <p>{topic.note}</p>
                </details>
              )}
              <div className="flex flex-wrap gap-3 text-foreground">
                <button
                  type="button"
                  className="hover:underline"
                  onClick={() => choose("teach", gt`Teach me about ${{ topic: topic.title }}.`)}
                >{gt`Teach`}</button>
                <button
                  type="button"
                  className="hover:underline"
                  onClick={() =>
                    choose("practice", gt`Give me a practice problem on ${{ topic: topic.title }}.`)
                  }
                >{gt`Practice`}</button>
                {topic.next && (
                  <button
                    type="button"
                    className="hover:underline"
                    onClick={() => choose("review", gt`Quiz me on ${{ topic: topic.title }}.`)}
                  >
                    {gt`Review`} · {topic.next}
                  </button>
                )}
              </div>
            </details>
          ))}
        </>
      )}
    </section>
  );
}
