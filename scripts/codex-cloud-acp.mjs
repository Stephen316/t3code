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
  if (session.child) throw new Error("Cloud task already running");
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
  const child = NodeChildProcess.spawn("codex", args, { cwd: session.cwd, stdio: "pipe" });
  session.child = child;
  session.cancelled = false;
  let diagnostic = "";
  let completed = false;
  let answer = false;
  const exit = new Promise((resolve) => {
    child.once("error", (error) => {
      diagnostic = error.message;
      resolve(-1);
    });
    child.once("close", resolve);
  });
  child.stderr.setEncoding("utf8").on("data", (chunk) => {
    diagnostic = (diagnostic + chunk).slice(-2000);
  });
  child.stdin.on("error", (error) => {
    diagnostic = error.message;
  });
  child.stdin.end(prompt.map((block) => block.text).join("\n\n"));
  try {
    for await (const line of NodeReadline.createInterface({ input: child.stdout })) {
      if (!line.trim() || session.cancelled) continue;
      const event = JSON.parse(line);
      if (event.type === "thread.started") session.thread = event.thread_id;
      if (event.type === "turn.completed") completed = true;
      if (event.type === "turn.failed" || event.type === "error") {
        diagnostic = event.error?.message ?? event.message ?? diagnostic;
      }
      if (event.type === "item.completed" && event.item.type === "agent_message") {
        const text = event.item.text;
        if (!text) continue;
        send({
          method: "session/update",
          params: {
            sessionId,
            update: {
              sessionUpdate: "agent_message_chunk",
              content: { type: "text", text: (answer ? "\n\n" : "") + text },
            },
          },
        });
        answer = true;
      }
    }
    const code = await exit;
    if (session.cancelled) return { stopReason: "cancelled" };
    if (code !== 0 || !completed || !answer) {
      throw new Error(diagnostic || "Codex Cloud ended without an answer");
    }
    return { stopReason: "end_turn" };
  } finally {
    if (child.exitCode === null && !child.killed) child.kill();
    session.child = null;
  }
}

async function handle({ id, method, params }) {
  const session = sessions.get(params?.sessionId);
  if (method === "session/cancel") {
    if (session?.child) {
      session.cancelled = true;
      session.child.kill("SIGINT");
    }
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
        session.modelId = params.modelId;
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
  for (const session of sessions.values()) session.child?.kill();
});
