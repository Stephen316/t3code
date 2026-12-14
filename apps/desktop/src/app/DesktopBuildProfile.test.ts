import { assert, it } from "@effect/vitest";

import { resolveDesktopBuildProfile } from "./DesktopBuildProfile.ts";

it("validates isolated profile names before they become paths or bundle identifiers", () => {
  assert.equal(resolveDesktopBuildProfile(undefined), null);
  assert.equal(resolveDesktopBuildProfile("  "), null);
  assert.equal(resolveDesktopBuildProfile(" custom-2 "), "custom-2");
  for (const name of [
    "dev",
    "v2",
    "../userdata",
    "/tmp/profile",
    "Custom",
    "a.b",
    "a".repeat(41),
  ]) {
    assert.throws(() => resolveDesktopBuildProfile(name));
  }
});
