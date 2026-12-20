import { describe, expect, it } from "vite-plus/test";

import { isLearnProjectRoot, projectWorkspace } from "./learnWorkspace.ts";

describe("projectWorkspace", () => {
  it("puts folders inside ~/T3 Learn in Learn and everything else in Code", () => {
    expect(projectWorkspace("/Users/ada", "/Users/ada/T3 Learn/linear-algebra")).toBe("learn");
    expect(projectWorkspace("/Users/ada/", "/Users/ada/T3 Learn/a/b")).toBe("learn");
    expect(projectWorkspace("/Users/ada", "/Users/ada/code/app")).toBe("code");
    expect(projectWorkspace("/Users/ada", "/Users/ada/T3 Learning/x")).toBe("code");
  });

  it("does not treat the Learn folder itself as a Learn project", () => {
    expect(isLearnProjectRoot("/Users/ada", "/Users/ada/T3 Learn")).toBe(false);
  });

  it("falls back to Code when the server did not send its home folder", () => {
    expect(projectWorkspace(undefined, "/Users/ada/T3 Learn/x")).toBe("code");
  });

  it("matches Windows paths case-insensitively", () => {
    expect(projectWorkspace("C:\\Users\\Ada", "c:\\users\\ada\\t3 learn\\topic")).toBe("learn");
  });
});

import { ComposerContextId } from "@t3tools/contracts";
import { projectComposerContextForProvider } from "./composerContextReferences.ts";
it("only adds coaching to explicit Learn messages with a known mode", () => {
  const project = (payload: string, text = "energy") =>
    projectComposerContextForProvider({
      text,
      records: [
        {
          version: 1,
          contextId: ComposerContextId.make("t3-learn"),
          kind: "t3-learn",
          label: "T3 Learn",
          payload,
        },
      ],
    });
  for (const mode of ["teach", "practice", "review"])
    expect(project(mode)).toContain("T3 Learn (" + mode + ")");
  expect(project("bad")).toBe("energy");
  expect(project("practice", "/help")).toBe("/help");
  expect(projectComposerContextForProvider({ text: "energy", records: [] })).toBe("energy");
});
