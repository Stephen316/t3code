import * as Schema from "effect/Schema";
import type { StudyMode } from "@t3tools/shared/learnWorkspace";
import { useLocalStorage, readLocalStorageValue } from "../../hooks/useLocalStorage";
const Mode = Schema.Literals(["teach", "practice", "review"]);
const key = (thread: string) => "t3code:study-mode:" + thread;
export function useStudyMode(thread: string) {
  return useLocalStorage(key(thread), "teach" as StudyMode, Mode);
}
export function readStudyMode(thread: string) {
  return readLocalStorageValue(key(thread), "teach" as StudyMode, Mode);
}
