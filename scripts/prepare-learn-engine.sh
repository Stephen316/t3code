#!/bin/bash
# Build the optional Learn-only desktop resource. Use an empty output path.
set -euo pipefail
installer="$PWD/scripts/prepare-learn-engine.sh"
revision=52fb77b663cd41121dfdcd64f73a4cfc78bd74ae
out=${1:?Supply an absolute output path}
[[ "$out" == /* && ! -e "$out" ]] || exit 1
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
git init -q
git fetch --depth=1 https://github.com/amosblomqvist/learnharness.git "$revision"
git checkout -q --detach "$revision"
export NEXT_TELEMETRY_DISABLED=1 ELECTRON_SKIP_BINARY_DOWNLOAD=1
npm ci --no-audit --no-fund
npm run plugins:setup
# The embedded server runs in T3's Node mode. Use upstream's system Chrome
# fallback for demo rendering instead of launching T3 as a browser helper.
node --input-type=module <<'JS'
import fs from 'node:fs';
// T3 owns only the server lifecycle IPC. Use the upstream web credential
// owner for model discovery and sign-in, keeping desktop API authentication.
for (const name of ["chatgpt-bridge","subscription-bridge","subscription-runtime"]) {
  const file = "src/agent/"+name+".ts";
  const text = fs.readFileSync(file,"utf8");
  const updated = name === "subscription-runtime"
    ? text.replace('process.env.LH_DESKTOP_SERVER !== "1" && !process.env.LH_DESKTOP_API_SECRET && !!runtime().request','!!runtime().request')
    : text.replace(/return process.env.LH_DESKTOP_SERVER === "1" .*?process.connected === true;/,'return false;');
  if (text === updated) throw Error("Unexpected subscription adapter: "+name);
  fs.writeFileSync(file,updated);
}
const path = 'src/agent/subagents/headless.ts';
const input = fs.readFileSync(path, 'utf8');
const original = 'if (process.versions.electron) return process.execPath;';
if (!input.includes(original)) throw Error('Missing browser helper');
fs.writeFileSync(path, input.replace(original, 'if (process.versions.electron) return null;'));
JS
npm run build
node scripts/build-server.mjs
node scripts/smoke-server.mjs
# Have the OS bind a private ephemeral port and report it on the parent IPC
# channel. Never send the desktop capability to a guessed or recycled port.
node --input-type=module <<'JS'
import fs from 'node:fs';
const file = '.next/standalone/server.js';
const source = fs.readFileSync(file, 'utf8');
if (!source.includes('port: currentPort,')) throw Error('Unexpected Next entry point');
fs.writeFileSync(file, `
import net from 'node:net';
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (...args) {
  if (args[0] === 0 && args[1] === '127.0.0.1') {
    net.Server.prototype.listen = listen;
    this.once('listening', () => process.send?.(this.address().port));
  }
  return listen.apply(this, args);
};
process.once('disconnect', () => process.exit(0));
` + source.replace('port: currentPort,', 'port: 0,'));
JS
cat > .next/standalone/t3-lesson-preload.cjs <<'PRELOAD'
const { contextBridge, webUtils, ipcRenderer } = require("electron");
if (process.isMainFrame) {
  contextBridge.exposeInMainWorld("lh", {
    subscriptionTransport: "web",
    openSubscriptionBrowser: action => ipcRenderer.invoke("learn:provider", action),
    getPathForFile: file => webUtils.getPathForFile(file),
    chooseAttachmentFolder: () => ipcRenderer.invoke("learn:folder"),
  });
}
PRELOAD
cp LICENSE electron/server-title-guard.cjs .next/standalone/
git archive --format=tar.gz -o .next/standalone/learnharness-source.tar.gz HEAD
git diff > .next/standalone/embedded.patch
cp "$installer" .next/standalone/prepare-learn-engine.sh
mv .next/standalone "$out"
