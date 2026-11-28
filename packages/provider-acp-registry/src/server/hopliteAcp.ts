import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { AcpToolCallState } from "@t3tools/provider-acp/server/runtimeModel";
import type {
  AcpAdapterV2ExtensionContext,
  AcpAdapterV2SubagentUpdate,
} from "@t3tools/provider-acp/server/adapter";

// Hoplite streams each delegated task as a "Delegated task: <name>" tool call and re-sends
// every subagent in `_hoplite/subagents`. A subagent carries its starting call's toolCallId
// and moves to its own id if it outlives that call (https://hoplite.sh/docs/cli/acp).

export const HOPLITE_SUBAGENTS_NOTIFICATION = "_hoplite/subagents";

const DELEGATED_TASK_TITLE = /^Delegated task:\s*(.+)$/;
// Bounds the routing memory of a long-lived process; a run rarely starts more than a few dozen.
const MAX_TRACKED_SUBAGENTS = 500;

const HopliteSubagent = Schema.Struct({
  id: Schema.String,
  toolCallId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  name: Schema.optionalKey(Schema.NullOr(Schema.String)),
  status: Schema.String,
  prompt: Schema.optionalKey(Schema.NullOr(Schema.String)),
  summary: Schema.optionalKey(Schema.NullOr(Schema.String)),
});
type HopliteSubagent = typeof HopliteSubagent.Type;

const HopliteSubagentsNotification = Schema.Struct({
  sessionId: Schema.String,
  runId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  subagents: Schema.Array(HopliteSubagent),
});

type SubagentStatus = AcpAdapterV2SubagentUpdate["status"];

/** T3 has no "needs approval" subagent state; the approval itself surfaces as a request. */
function hopliteStatus(status: string): SubagentStatus {
  switch (status) {
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    case "interrupted":
      return "interrupted";
    default:
      return "running";
  }
}

const isTerminal = (status: string) =>
  status === "completed" || status === "failed" || status === "interrupted";

export const hopliteChildSessionId = (key: string) => `hoplite-subagent:${key}`;

const nonEmpty = (value: string | null | undefined) =>
  typeof value === "string" && value.trim().length > 0 ? value : null;

interface TrackedSubagent {
  /** The tool call T3 shows the subagent under; kept when the subagent moves to its own id. */
  key: string;
  record: HopliteSubagent;
  finished: boolean;
}

export function makeHopliteSubagentRouting() {
  const byId = new Map<string, TrackedSubagent>();
  const idsByKey = new Map<string, Set<string>>();
  const idByName = new Map<string, string>();

  const index = (tracked: TrackedSubagent) => {
    let ids = idsByKey.get(tracked.key);
    if (ids === undefined) {
      ids = new Set();
      idsByKey.set(tracked.key, ids);
    }
    ids.add(tracked.record.id);
  };

  const forget = (id: string) => {
    const tracked = byId.get(id);
    if (tracked === undefined) return;
    byId.delete(id);
    const ids = idsByKey.get(tracked.key);
    ids?.delete(id);
    if (ids?.size === 0) idsByKey.delete(tracked.key);
    const name = nonEmpty(tracked.record.name);
    if (name !== null && idByName.get(name) === id) idByName.delete(name);
  };

  const remember = (record: HopliteSubagent): TrackedSubagent => {
    const existing = byId.get(record.id);
    if (existing !== undefined) {
      existing.record = record;
      return existing;
    }
    const tracked: TrackedSubagent = {
      key: nonEmpty(record.toolCallId) ?? record.id,
      record,
      finished: false,
    };
    byId.set(record.id, tracked);
    index(tracked);
    const name = nonEmpty(record.name);
    if (name !== null) idByName.set(name, record.id);
    while (byId.size > MAX_TRACKED_SUBAGENTS) {
      const oldest = byId.keys().next().value;
      if (oldest === undefined) break;
      forget(oldest);
    }
    return tracked;
  };

  const lookup = (tool: AcpToolCallState, name: string | null): TrackedSubagent | undefined => {
    const sharing = idsByKey.get(tool.toolCallId);
    if (sharing !== undefined && sharing.size > 0) {
      const ids = [...sharing];
      const named =
        name === null ? undefined : ids.find((id) => byId.get(id)?.record.name === name);
      return byId.get(named ?? ids[0]!);
    }
    const own = byId.get(tool.toolCallId);
    if (own !== undefined) return own;
    const byName = name === null ? undefined : idByName.get(name);
    return byName === undefined ? undefined : byId.get(byName);
  };

  const registerExtensions = (context: AcpAdapterV2ExtensionContext) =>
    context.runtime.handleExtNotification(
      HOPLITE_SUBAGENTS_NOTIFICATION,
      HopliteSubagentsNotification,
      (notification) =>
        Effect.forEach(
          // Record the whole snapshot first, so a batch is judged with all of its subagents.
          notification.subagents.map(remember),
          (tracked) => {
            const record = tracked.record;
            if (tracked.finished || !isTerminal(record.status)) return Effect.void;
            tracked.finished = true;
            // A batch shares one call; it ends once every subagent in it has.
            const siblings = [...(idsByKey.get(tracked.key) ?? [])].flatMap((id) => {
              const sibling = byId.get(id);
              return sibling === undefined ? [] : [sibling];
            });
            if (siblings.some((sibling) => !sibling.finished)) return Effect.void;
            const failed = siblings.some((sibling) => sibling.record.status === "failed");
            const interrupted = siblings.every(
              (sibling) => sibling.record.status === "interrupted",
            );
            const summaries = siblings.flatMap((sibling) => {
              const summary = nonEmpty(sibling.record.summary);
              return summary === null ? [] : [summary];
            });
            return context.finishSubagent({
              sessionId: notification.sessionId,
              childSessionId: hopliteChildSessionId(tracked.key),
              status: failed ? "failed" : interrupted ? "cancelled" : "completed",
              result: summaries.length === 0 ? null : summaries.join("\n\n"),
            });
          },
          { discard: true },
        ),
    );

  const extractSubagentUpdate = (
    tool: AcpToolCallState,
  ): AcpAdapterV2SubagentUpdate | undefined => {
    const name = DELEGATED_TASK_TITLE.exec(tool.title ?? "")?.[1]?.trim() ?? null;
    const known = lookup(tool, name);
    if (known === undefined && name === null) return undefined;
    // A subagent that outlived its starting call streams under its own id; both update one row.
    const key = known?.key ?? tool.toolCallId;
    const record = known?.record;
    const input = tool.data.rawInput;
    const inputPrompt =
      typeof input === "object" && input !== null && "prompt" in input
        ? (input as { readonly prompt?: unknown }).prompt
        : undefined;
    const status: SubagentStatus =
      record !== undefined
        ? hopliteStatus(record.status)
        : tool.status === "failed"
          ? "failed"
          : tool.status === "completed"
            ? "completed"
            : "running";
    const output = tool.data.rawOutput;
    const toolResult =
      typeof output === "string" ? output : tool.detail !== undefined ? tool.detail : null;
    return {
      nativeTaskId: record?.id ?? tool.toolCallId,
      childSessionId: hopliteChildSessionId(key),
      prompt:
        nonEmpty(record?.prompt) ??
        (typeof inputPrompt === "string" ? inputPrompt : null) ??
        name ??
        "",
      title: nonEmpty(record?.name) ?? name,
      model: null,
      status,
      result:
        status === "running"
          ? null
          : (nonEmpty(record?.summary) ?? (record === undefined ? toolResult : null)),
    };
  };

  return { registerExtensions, extractSubagentUpdate };
}

/** `hoplite acp` (or a wrapper named after it) launched as a local ACP agent. */
export function isHopliteCommand(commandPath: string): boolean {
  return /^(?:hoplite(?:-acp)?|hplt)(?:\.(?:exe|cmd))?$/i.test(
    commandPath.split(/[\\/]/).pop() ?? "",
  );
}
