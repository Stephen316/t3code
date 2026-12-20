// oxlint-disable effecttsgo/node-builtin-import -- Native Electron child IPC and per-window filesystem lifecycle.
import * as Electron from "electron";
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { isLearnProjectRoot } from "@t3tools/shared/learnWorkspace";

const sessions = new Map<string, Promise<Electron.BrowserWindow>>();

export async function openLesson(root: string) {
  const subject = await NodeFSP.realpath(root);
  const home = await NodeFSP.realpath(NodeOS.homedir());
  if (!isLearnProjectRoot(home, subject) || !(await NodeFSP.stat(subject)).isDirectory()) {
    throw new Error("Invalid Learn subject");
  }
  let pending = sessions.get(subject);
  if (!pending) {
    pending = startLesson(subject);
    sessions.set(subject, pending);
  }
  try {
    const win = await pending;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  } catch (error) {
    if (sessions.get(subject) === pending) sessions.delete(subject);
    throw error;
  }
}

async function startLesson(subject: string) {
  const runtime = NodePath.join(process.resourcesPath, "learn-harness");
  await NodeFSP.access(NodePath.join(runtime, "server.js"));
  const key = NodeCrypto.createHash("sha256").update(subject).digest("hex");
  const folder = NodePath.join(Electron.app.getPath("userData"), "learn", key);
  await NodeFSP.mkdir(folder, { recursive: true, mode: 0o700 });
  const secret = NodeCrypto.randomBytes(32).toString("hex");
  const win = new Electron.BrowserWindow({
    show: false,
    width: 1150,
    height: 800,
    minWidth: 640,
    minHeight: 480,
    title: "T3 Learn · " + NodePath.basename(subject),
    backgroundColor: "#191919",
    webPreferences: {
      preload: NodePath.join(runtime, "t3-lesson-preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      partition: "learn-" + key,
    },
  });
  const contents = win.webContents;
  const session = contents.session;
  const child = NodeChildProcess.spawn(
    process.execPath,
    [
      "--require",
      NodePath.join(runtime, "server-title-guard.cjs"),
      NodePath.join(runtime, "server.js"),
    ],
    {
      cwd: runtime,
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      env: {
        HOME: NodeOS.homedir(),
        PATH: process.env.PATH,
        TMPDIR: NodeOS.tmpdir(),
        SystemRoot: process.env.SystemRoot,
        ELECTRON_RUN_AS_NODE: "1",
        NODE_ENV: "production",
        HOSTNAME: "127.0.0.1",
        NEXT_TELEMETRY_DISABLED: "1",
        LH_DESKTOP_SERVER: "1",
        LH_DESKTOP_API_SECRET: secret,
        LH_DATA_DIR: NodePath.join(folder, "data"),
        LH_AUTH_FILE: NodePath.join(folder, "auth.json"),
      },
    },
  );
  win.once("closed", () => {
    sessions.delete(subject);
    session.webRequest.onBeforeSendHeaders(null);
    if (child.exitCode === null) child.kill();
  });
  win.on("page-title-updated", (event) => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  try {
    const port = await new Promise<number>((resolve, reject) => {
      // oxlint-disable-next-line effecttsgo/global-timers -- Bound the native IPC handshake until exit or port delivery.
      const timer = setTimeout(() => reject(new Error("Lesson startup timed out")), 30000);
      child.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.once("exit", () => {
        clearTimeout(timer);
        reject(new Error("Lesson server stopped"));
        if (!win.isDestroyed()) win.destroy();
      });
      child.once("message", (value) => {
        clearTimeout(timer);
        if (typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 65535)
          resolve(value);
        else reject(new Error("Invalid lesson port"));
      });
    });
    const origin = "http://127.0.0.1:" + port;
    contents.ipc.handle("learn:folder", async (event) => {
      if (
        event.senderFrame !== contents.mainFrame ||
        !contents.mainFrame.url.startsWith(origin + "/")
      )
        return null;
      const selection = await Electron.dialog.showOpenDialog(win, {
        defaultPath: subject,
        properties: ["openDirectory"],
      });
      return selection.canceled ? null : (selection.filePaths[0] ?? null);
    });
    contents.on("will-redirect", (event, url) => {
      if (new URL(url).origin !== origin) event.preventDefault();
    });
    contents.on("will-navigate", (event, url) => {
      if (new URL(url).origin !== origin) event.preventDefault();
    });
    session.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers = { ...details.requestHeaders };
      for (const name of Object.keys(headers)) {
        if (name.toLowerCase() === "x-learnharness-desktop") delete headers[name];
      }
      const target = new URL(details.url);
      if (
        !contents.isDestroyed() &&
        details.webContentsId === contents.id &&
        details.frame === contents.mainFrame &&
        contents.mainFrame.url.startsWith(origin + "/") &&
        target.origin === origin &&
        (target.pathname === "/api" || target.pathname.startsWith("/api/"))
      ) {
        headers["x-learnharness-desktop"] = secret;
      }
      callback({ requestHeaders: headers });
    });
    contents.on("did-finish-load", () => {
      if (new URL(contents.getURL()).origin !== origin) return;
      void contents.insertCSS(`
        html:root { --font-jetbrains: system-ui !important; --font-title: system-ui !important;
          --font-prose: system-ui !important; --font-mono: ui-monospace, monospace !important; --radius: 6px !important; }
        html.dark { --background:#191919 !important; --card:#232323 !important; --popover:#292929 !important;
          --border:#393939 !important; --muted:#262626 !important; --accent:#343434 !important; }
      `);
    });
    const timeout = AbortSignal.timeout(30000);
    const stop = () => {
      if (!win.isDestroyed()) win.destroy();
    };
    timeout.addEventListener("abort", stop, { once: true });
    await win.loadURL(origin);
    timeout.removeEventListener("abort", stop);
    return win;
  } catch (error) {
    if (!win.isDestroyed()) win.destroy();
    throw error;
  }
}
