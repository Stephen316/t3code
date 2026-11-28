import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import type { AcpAdapterV2ExtensionContext } from "@t3tools/provider-acp/server/adapter";
import type { AcpToolCallState } from "@t3tools/provider-acp/server/runtimeModel";

import {
  HOPLITE_SUBAGENTS_NOTIFICATION,
  hopliteChildSessionId,
  isHopliteCommand,
  makeHopliteSubagentRouting,
} from "./hopliteAcp.ts";

type Finished = Parameters<AcpAdapterV2ExtensionContext["finishSubagent"]>[0];

function harness() {
  const routing = makeHopliteSubagentRouting();
  const finished: Array<Finished> = [];
  let handler: ((payload: unknown) => Effect.Effect<void>) | undefined;
  const context = {
    runtime: {
      handleExtNotification: (method: string, _schema: unknown, next: typeof handler) => {
        assert.equal(method, HOPLITE_SUBAGENTS_NOTIFICATION);
        handler = next;
        return Effect.void;
      },
    },
    finishSubagent: (notice: Finished) => Effect.sync(() => void finished.push(notice)),
  } as unknown as AcpAdapterV2ExtensionContext;
  const send = (subagents: ReadonlyArray<Record<string, unknown>>) =>
    Effect.gen(function* () {
      assert.isDefined(handler);
      yield* handler!({ sessionId: "thr_1", runId: "run_1", subagents });
    });
  return { routing, finished, context, send };
}

const delegated = (overrides: Partial<AcpToolCallState> = {}): AcpToolCallState => ({
  toolCallId: "call_1",
  kind: "think",
  title: "Delegated task: Audit tests",
  status: "inProgress",
  data: {},
  ...overrides,
});

describe("hoplite subagents", () => {
  it.effect("shows a delegated task before its snapshot arrives", () =>
    Effect.sync(() => {
      const { routing } = harness();
      const update = routing.extractSubagentUpdate(delegated());
      assert.deepInclude(update, {
        nativeTaskId: "call_1",
        childSessionId: hopliteChildSessionId("call_1"),
        title: "Audit tests",
        status: "running",
        result: null,
      });
    }),
  );

  it.effect("ignores ordinary tool calls", () =>
    Effect.sync(() => {
      const { routing } = harness();
      assert.isUndefined(
        routing.extractSubagentUpdate({ toolCallId: "x", title: "Read file", data: {} }),
      );
    }),
  );

  it.effect("prefers the snapshot's prompt and status over the tool call's", () =>
    Effect.gen(function* () {
      const { routing, context, send } = harness();
      yield* routing.registerExtensions(context);
      yield* send([
        {
          id: "sub_1",
          toolCallId: "call_1",
          name: "Audit tests",
          status: "waiting_approval",
          prompt: "Find flaky tests",
        },
      ]);
      // The starting call returned, but the subagent still runs.
      const update = routing.extractSubagentUpdate(delegated({ status: "completed" }));
      assert.deepInclude(update, {
        nativeTaskId: "sub_1",
        prompt: "Find flaky tests",
        status: "running",
        result: null,
      });
    }),
  );

  it.effect("finishes a subagent once, with its summary", () =>
    Effect.gen(function* () {
      const { routing, context, send, finished } = harness();
      yield* routing.registerExtensions(context);
      yield* send([{ id: "sub_1", toolCallId: "call_1", status: "running" }]);
      assert.lengthOf(finished, 0);
      const done = { id: "sub_1", toolCallId: "call_1", status: "completed", summary: "2 flaky" };
      yield* send([done]);
      yield* send([done]);
      assert.deepEqual(finished, [
        {
          sessionId: "thr_1",
          childSessionId: hopliteChildSessionId("call_1"),
          status: "completed",
          result: "2 flaky",
        },
      ]);
    }),
  );

  it.effect("keeps the row when a subagent moves to its own id", () =>
    Effect.gen(function* () {
      const { routing, context, send, finished } = harness();
      yield* routing.registerExtensions(context);
      yield* send([{ id: "sub_1", toolCallId: "call_1", status: "running" }]);
      yield* send([{ id: "sub_1", toolCallId: "sub_1", status: "running" }]);
      const own = routing.extractSubagentUpdate({ toolCallId: "sub_1", title: "Agent", data: {} });
      assert.equal(own?.childSessionId, hopliteChildSessionId("call_1"));
      yield* send([{ id: "sub_1", toolCallId: "sub_1", status: "interrupted" }]);
      assert.deepEqual(
        finished.map((notice) => [notice.childSessionId, notice.status]),
        [[hopliteChildSessionId("call_1"), "cancelled"]],
      );
    }),
  );

  it.effect("ends a batch that shares one call when its last subagent ends", () =>
    Effect.gen(function* () {
      const { routing, context, send, finished } = harness();
      yield* routing.registerExtensions(context);
      yield* send([
        { id: "a", toolCallId: "call_1", status: "completed", summary: "A done" },
        { id: "b", toolCallId: "call_1", status: "running" },
      ]);
      assert.lengthOf(finished, 0);
      yield* send([
        { id: "a", toolCallId: "call_1", status: "completed", summary: "A done" },
        { id: "b", toolCallId: "call_1", status: "failed", summary: "B broke" },
      ]);
      assert.deepEqual(finished, [
        {
          sessionId: "thr_1",
          childSessionId: hopliteChildSessionId("call_1"),
          status: "failed",
          result: "A done\n\nB broke",
        },
      ]);
    }),
  );
});

describe("isHopliteCommand", () => {
  it("recognizes the CLI, its alias, and a wrapper", () => {
    for (const command of ["hoplite", "/opt/homebrew/bin/hoplite", "hplt", "hoplite-acp.cmd"]) {
      assert.isTrue(isHopliteCommand(command), command);
    }
    for (const command of ["hoplitex", "copilot", ""]) {
      assert.isFalse(isHopliteCommand(command), command);
    }
  });
});
