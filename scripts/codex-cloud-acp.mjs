#!/usr/bin/env node
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeReadline from "node:readline";

const model = { modelId: "codex-cloud", name: "Codex Cloud" };
const terraHigh = { modelId: "gpt-6.1-terra-high", name: "GPT-6.1 Terra High" };
const availableModels = [model, terraHigh];
const sessions = new Map();
const send = (payload) =>
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...payload }) + "\n");

async function prompt(session, { sessionId, prompt }) {
  if (session.cancel) throw new Error("Cloud task already running");
  if (!prompt.length || prompt.some((block) => block.type !== "text")) {
    throw new Error("Codex Cloud delegation requires a text task");
  }
  const args = ["exec"];
  if (session.thread) args.push("resume");
  args.push("--cloud", "--json", "--skip-git-repo-check");
  if (session.modelId === terraHigh.modelId)
    args.push("--model", "gpt-6.1-terra", "--effort", "high");
  if (session.thread) args.push(session.thread);
  else if (process.env.T3_CLOUD_ENV_ID) args.push("--env", process.env.T3_CLOUD_ENV_ID);
  args.push("-");
  const task = prompt.map((block) => block.text).join("\n\n");
  const child = NodeChildProcess.spawn("codex", args, { cwd: session.cwd, stdio: "pipe" });
  let diagnostic = "";
  let completed = false;
  let cancelled = false;
  let failed = false;
  let killTimer;
  const answers = [];
  const closed = new Promise((resolve) => child.once("close", resolve));
  const stop = (signal) => {
    if (killTimer) return;
    killTimer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      child.stdout.destroy();
      child.stderr.destroy();
      child.stdin.destroy();
    }, 2000);
    child.kill(signal);
  };
  session.cancel = () => {
    cancelled = true;
    stop("SIGINT");
  };
  const fail = (error) => {
    if (failed || cancelled) return;
    failed = true;
    diagnostic = error.message;
    stop("SIGTERM");
  };
  child.on("error", fail);
  child.stdin.on("error", fail);
  child.stderr.on("error", fail);
  child.stderr.setEncoding("utf8").on("data", (chunk) => {
    if (!failed) diagnostic = (diagnostic + chunk).slice(-2000);
  });
  const lines = NodeReadline.createInterface({ input: child.stdout });
  lines.on("error", fail);
  lines.on("line", (line) => {
    if (!line.trim() || cancelled || failed) return;
    try {
      const event = JSON.parse(line);
      if (event.type === "thread.started") session.thread = event.thread_id;
      if (event.type === "turn.completed") completed = true;
      if (event.type === "turn.failed") {
        fail(new Error(event.error?.message ?? "Codex Cloud turn failed"));
      }
      if (event.type === "error") diagnostic = event.message ?? diagnostic;
      if (
        event.type === "item.completed" &&
        event.item.type === "agent_message" &&
        event.item.phase === "final_answer" &&
        event.item.text?.trim()
      ) {
        answers.push(event.item.text);
      }
    } catch (error) {
      fail(error);
    }
  });
  try {
    child.stdin.end(task);
    const code = await closed;
    if (cancelled) return { stopReason: "cancelled" };
    if (failed || code !== 0 || !completed || !answers.length) {
      throw new Error(diagnostic || "Codex Cloud ended without a final answer");
    }
    send({
      method: "session/update",
      params: {
        sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: answers.join("\n\n") },
        },
      },
    });
    return { stopReason: "end_turn" };
  } finally {
    if (child.exitCode === null && child.signalCode === null && child.pid) stop("SIGTERM");
    await closed;
    clearTimeout(killTimer);
    lines.close();
    session.cancel = null;
  }
}

async function handle({ id, method, params }) {
  const session = sessions.get(params?.sessionId);
  if (method === "session/cancel") {
    session?.cancel?.();
    return;
  }
  if (id === undefined) return;
  try {
    let result;
    switch (method) {
      case "initialize":
        result = {
          protocolVersion: 1,
          agentInfo: { name: "codex-cloud", version: "1.0.0" },
          agentCapabilities: {},
          authMethods: [],
        };
        break;
      case "session/new": {
        const sessionId = NodeCrypto.randomUUID();
        sessions.set(sessionId, { cwd: params.cwd, modelId: model.modelId });
        result = { sessionId, models: { currentModelId: model.modelId, availableModels } };
        break;
      }
      case "session/set_model":
        if (!session || !availableModels.some((entry) => entry.modelId === params.modelId))
          throw new Error("Unknown Cloud session or model");
        if (session.modelId !== params.modelId) {
          if (session.cancel) throw new Error("Cannot change models during a Cloud task");
          if (session.thread && params.modelId === model.modelId) {
            throw new Error("Start a new Cloud session to return to the default model");
          }
          session.modelId = params.modelId;
        }
        result = {};
        break;
      case "session/prompt":
        if (!session) throw new Error("Unknown Cloud session");
        result = await prompt(session, params);
        break;
      default:
        send({ id, error: { code: -32601, message: "Method not found" } });
        return;
    }
    send({ id, result });
  } catch (error) {
    send({ id, error: { code: -32603, message: error.message } });
  }
}

const input = NodeReadline.createInterface({ input: process.stdin });
input.on("line", (line) => {
  try {
    void handle(JSON.parse(line));
  } catch {
    send({ id: null, error: { code: -32700, message: "Parse error" } });
  }
});
input.on("close", () => {
  for (const session of sessions.values()) session.cancel?.();
});
