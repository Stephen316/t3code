import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { vi } from "vite-plus/test";

import * as DesktopConfig from "./DesktopConfig.ts";
import { resolveDesktopBaseDir, resolveDesktopStateDir } from "./DesktopStatePaths.ts";
import { resolveUserDataPath } from "./DesktopUserData.ts";

// Set the same build-time constant that Vite injects into a packaged desktop.
vi.hoisted(() => vi.stubGlobal("__T3CODE_BUILD_PROFILE__", "custom"));
vi.unstubAllGlobals();

it.effect("isolates backend and Electron data and refuses upstream updates", () =>
  Effect.gen(function* () {
    const joinPath = (...parts: string[]) => parts.join("/");
    const baseDir = resolveDesktopBaseDir({
      homeDirectory: "/Users/alice",
      joinPath,
      t3Home: Option.none(),
    });
    assert.equal(baseDir, "/Users/alice/.t3/profiles/custom");
    assert.equal(
      resolveDesktopStateDir({ baseDir, isDevelopment: false, joinPath, t3Home: Option.none() }),
      "/Users/alice/.t3/profiles/custom/userdata",
    );
    assert.equal(
      resolveDesktopBaseDir({
        homeDirectory: "/Users/alice",
        joinPath,
        t3Home: Option.some("/explicit"),
      }),
      "/explicit",
    );
    for (const platform of ["darwin", "win32", "linux"] as const) {
      assert.equal(
        yield* resolveUserDataPath({
          appDataDirectory: "/app-data",
          isDevelopment: false,
          platform,
        }),
        "/app-data/t3code-custom",
      );
    }
    const config = yield* DesktopConfig.DesktopConfig.pipe(
      Effect.provide(DesktopConfig.layerTest({ T3CODE_DISABLE_AUTO_UPDATE: "false" })),
    );
    assert.isTrue(config.disableAutoUpdate);
  }).pipe(Effect.provide(NodeServices.layer)),
);
