// oxlint-disable effecttsgo/node-builtin-import -- Native Electron child IPC and per-window filesystem lifecycle.
import * as Electron from "electron";
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { isLearnProjectRoot } from "@t3tools/shared/learnWorkspace";

interface Lesson {
  root: string;
  theme: string;
  controller: AbortController;
  visible: boolean;
  updateVisibility?: () => void;
  release?: (ok: boolean) => void;
}
const sessions = new WeakMap<Electron.BrowserWindow, Lesson>();

type LessonFrame = { top: number; bottom: number; width: number };
const frames = new WeakMap<Electron.BrowserWindow, LessonFrame>();
const layouts = new WeakMap<Electron.BrowserWindow, () => void>();
export function layoutLesson(win: Electron.BrowserWindow, frame: LessonFrame) {
  frames.set(win, frame);
  layouts.get(win)?.();
}

export async function openLesson(
  win: Electron.BrowserWindow,
  root: string,
  palette: Readonly<Record<string, string>>,
) {
  const previous = sessions.get(win);
  if (!root) {
    if (previous) {
      previous.visible = false;
      previous.updateVisibility?.();
      previous.release?.(true);
    }
    return true;
  }
  const theme = JSON.stringify(palette);
  if (
    previous &&
    previous.root === root &&
    previous.theme === theme &&
    !previous.controller.signal.aborted
  ) {
    previous.release?.(true);
    previous.visible = true;
    previous.updateVisibility?.();
    return new Promise<boolean>((resolve) => {
      previous.release = resolve;
    });
  }
  previous?.controller.abort();
  const lesson: Lesson = { root, theme, controller: new AbortController(), visible: true };
  sessions.set(win, lesson);
  const result = new Promise<boolean>((resolve) => {
    lesson.release = resolve;
  });
  void runLesson(win, lesson, palette).then(
    (ok) => lesson.release?.(ok),
    () => lesson.release?.(false),
  );
  return result;
}

async function runLesson(
  win: Electron.BrowserWindow,
  lesson: Lesson,
  palette: Readonly<Record<string, string>>,
) {
  const { controller, root } = lesson;
  const close = () => controller.abort();
  win.once("closed", close);
  // Same-document route changes (including the workspace switch) keep the owner.
  win.webContents.once("did-navigate", close);
  win.webContents.once("render-process-gone", close);
  try {
    const subject = await NodeFSP.realpath(root);
    const home = await NodeFSP.realpath(NodeOS.homedir());
    if (!isLearnProjectRoot(home, subject) || !(await NodeFSP.stat(subject)).isDirectory())
      return false;
    const runtime = NodePath.join(process.resourcesPath, "learn-harness");
    await NodeFSP.access(NodePath.join(runtime, "server.js"));
    return await startLesson(win, subject, runtime, palette, lesson);
  } finally {
    win.off("closed", close);
    if (!win.isDestroyed()) {
      win.webContents.off("did-navigate", close);
      win.webContents.off("render-process-gone", close);
    }
    if (sessions.get(win) === lesson) sessions.delete(win);
  }
}

async function startLesson(
  win: Electron.BrowserWindow,
  subject: string,
  runtime: string,
  palette: Readonly<Record<string, string>>,
  lesson: Lesson,
) {
  const { signal } = lesson.controller;
  const key = NodeCrypto.createHash("sha256").update(subject).digest("hex");
  const folder = NodePath.join(Electron.app.getPath("userData"), "learn", key);
  await NodeFSP.mkdir(folder, { recursive: true, mode: 0o700 });
  const secret = NodeCrypto.randomBytes(32).toString("hex");
  if (signal.aborted) return false;
  const view = new Electron.WebContentsView({
    webPreferences: {
      preload: NodePath.join(runtime, "t3-lesson-preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      partition: "learn-" + key + "-" + win.id,
    },
  });
  const contents = view.webContents;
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
  let lastWidth = -1;
  let widthStyle: Promise<string> | undefined;
  const resize = () => {
    const frame = frames.get(win);
    if (!frame || win.isDestroyed() || contents.isDestroyed()) return;
    const { width, height } = win.getContentBounds();
    const zoom = win.webContents.getZoomFactor();
    const y = Math.max(0, Math.round(frame.top * zoom));
    const bottom = Math.max(0, Math.round(frame.bottom * zoom));
    view.setBounds({ x: 0, y, width, height: Math.max(0, height - y - bottom) });
    contents.setZoomFactor(zoom);
    const sidebar = Math.max(0, Math.min(frame.width, Math.round(width / zoom)));
    if (lastWidth === sidebar) return;
    lastWidth = sidebar;
    const previous = widthStyle;
    widthStyle = contents.insertCSS(
      "aside.sidebar-motion, aside.sidebar-motion > div {width:" +
        sidebar +
        "px !important;transition:none !important}",
      { cssOrigin: "user" },
    );
    if (previous)
      void previous
        .then((key) => {
          if (!contents.isDestroyed()) return contents.removeInsertedCSS(key);
        })
        .catch(() => undefined);
  };
  const close = () => {
    if (!contents.isDestroyed()) contents.close({ waitForBeforeUnload: false });
  };
  signal.addEventListener("abort", close, { once: true });
  contents.once("destroyed", () => {
    if (child.exitCode === null) child.kill();
  });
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
        close();
      });
      child.once("message", (value) => {
        clearTimeout(timer);
        if (typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 65535)
          resolve(value);
        else reject(new Error("Invalid lesson port"));
      });
    });
    const origin = "http://127.0.0.1:" + port;
    contents.ipc.handle("learn:provider", async (event, action: unknown) => {
      if (
        event.senderFrame !== contents.mainFrame ||
        !contents.mainFrame.url.startsWith(origin + "/") ||
        typeof action !== "string" ||
        !/^\/api\/subscriptions\/browser\?id=[0-9a-f-]{36}$/.test(action)
      )
        return;
      // oxlint-disable-next-line effecttsgo/global-fetch -- Local owner returns an unfollowed 303 to the native sign-in bridge.
      const response = await fetch(new URL(action, origin), {
        method: "POST",
        redirect: "manual",
        headers: { origin, "x-learnharness-subscriptions": "1", "x-learnharness-desktop": secret },
        signal: AbortSignal.timeout(15000),
      });
      const url = response.headers.get("location");
      if (response.status !== 303 || !url) throw new Error("Expired provider sign-in");
      const target = new URL(url);
      if (target.protocol !== "https:" || target.username || target.password)
        throw new Error("Invalid provider");
      await Electron.shell.openExternal(target.href);
    });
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
    const colors = Object.entries(palette)
      .filter(([name, value]) => /^[a-z-]+$/.test(name) && /^[a-z0-9#.,%() /+-]+$/i.test(value))
      .map(([name, value]) => "--" + name + ":" + value + " !important;")
      .join("");
    contents.on("did-finish-load", () => {
      if (!contents.getURL().startsWith(origin + "/")) return;
      void contents.insertCSS(
        `
        html:root { ${colors}
          color-scheme:var(--scheme) !important;
          --lh-error:var(--destructive) !important;
          --lh-success:var(--success) !important;
          --lh-warning:var(--warning) !important;
          --font-jetbrains: system-ui !important; --font-title: system-ui !important;
          --font-prose: system-ui !important; --font-mono: ui-monospace, monospace !important;
          --radius: 6px !important; --lh-accent:var(--primary) !important;
          --lh-ink-strong:var(--foreground) !important; --lh-line-strong:var(--foreground) !important;
          --lh-ink-code:var(--code-foreground) !important; --lh-ink-italic:var(--foreground) !important; }
        aside.sidebar-motion {
          --background: var(--sidebar);
          --foreground: var(--sidebar-foreground);
          --muted-foreground: var(--sidebar-muted-foreground);
          --accent: var(--sidebar-row-hover);
          --accent-foreground: var(--sidebar-foreground);
          --border: var(--sidebar-border);
          color: var(--sidebar-foreground);
        }
        aside.sidebar-motion .lh-lights-gutter, [aria-label="Open sidebar"].sidebar-motion { display:none !important; }
        aside.sidebar-motion { font-family:system-ui; font-size:13px; }
        aside.sidebar-motion .bg-accent { background-color: var(--sidebar-row-selected) !important; }
        aside.sidebar-motion .bg-accent:hover { background-color: var(--sidebar-row-active) !important; }
        aside.sidebar-motion input { background-color: var(--sidebar-control-surface) !important; }
        pre {background-color:var(--code-background) !important;color:var(--code-foreground) !important}
        [role=dialog] h2 {font-size:18px; font-weight:600; letter-spacing:normal}
      `,
        { cssOrigin: "user" },
      );
    });
    const timeout = AbortSignal.timeout(30000);
    timeout.addEventListener("abort", close, { once: true });
    await contents.loadURL(origin);
    timeout.removeEventListener("abort", close);
    if (signal.aborted || contents.isDestroyed()) return false;
    view.setVisible(false);
    win.contentView.addChildView(view);
    layouts.set(win, resize);
    win.on("resize", resize);
    lesson.updateVisibility = () => {
      if (contents.isDestroyed() || win.isDestroyed()) return;
      resize();
      view.setVisible(lesson.visible);
      if (lesson.visible) contents.focus();
    };
    lesson.updateVisibility();
    await new Promise<void>((resolve) => contents.once("destroyed", () => resolve()));
    return false;
  } catch {
    return false;
  } finally {
    signal.removeEventListener("abort", close);
    if (layouts.get(win) === resize) layouts.delete(win);
    win.off("resize", resize);
    if (!win.isDestroyed()) win.contentView.removeChildView(view);
    session.webRequest.onBeforeSendHeaders(null);
    close();
    if (child.exitCode === null) child.kill();
  }
}
