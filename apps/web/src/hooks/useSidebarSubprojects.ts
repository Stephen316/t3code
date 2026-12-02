import * as Schema from "effect/Schema";
import { useLocalStorage } from "./useLocalStorage";

export const SidebarSubproject = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  threadKeys: Schema.Array(Schema.String),
  sourceProjectKey: Schema.optionalKey(Schema.String),
});
export type SidebarSubproject = typeof SidebarSubproject.Type;
const ThreadOwners = Schema.Record(Schema.String, Schema.String);
const Subprojects = Schema.Record(Schema.String, Schema.Array(SidebarSubproject));

export function moveThreadToSubproject(
  groups: readonly SidebarSubproject[],
  threadKey: string,
  targetId: string | null,
): readonly SidebarSubproject[] {
  if (targetId !== null && !groups.some((group) => group.id === targetId)) return groups;
  return groups.map((group) => ({
    ...group,
    threadKeys: [
      ...group.threadKeys.filter((key) => key !== threadKey),
      ...(group.id === targetId ? [threadKey] : []),
    ],
  }));
}

export function useSidebarSubprojects() {
  const [byProject, setByProject] = useLocalStorage(
    "t3code:sidebar-subprojects:v1",
    {},
    Subprojects,
  );
  const [threadOwners, setThreadOwners] = useLocalStorage(
    "t3code:sidebar-thread-projects:v1",
    {},
    ThreadOwners,
  );
  const update = (
    projectKey: string,
    change: (groups: readonly SidebarSubproject[]) => readonly SidebarSubproject[],
  ) => setByProject((current) => ({ ...current, [projectKey]: change(current[projectKey] ?? []) }));
  const move = (sourceKey: string, id: string, targetKey: string, beforeId?: string) => {
    const group = byProject[sourceKey]?.find((candidate) => candidate.id === id);
    if (!group) return;
    setByProject((current) => moveSubproject(current, sourceKey, id, targetKey, beforeId));
    if (sourceKey !== targetKey)
      setThreadOwners((current) => ({
        ...current,
        ...Object.fromEntries(group.threadKeys.map((key) => [key, targetKey])),
      }));
  };
  return { byProject, update, move, threadOwners };
}

export function moveSubproject(
  current: typeof Subprojects.Type,
  sourceKey: string,
  id: string,
  targetKey: string,
  beforeId?: string,
): typeof Subprojects.Type {
  const group = current[sourceKey]?.find((candidate) => candidate.id === id);
  if (!group || (sourceKey === targetKey && beforeId === id)) return current;
  const remaining = (current[sourceKey] ?? []).filter((candidate) => candidate.id !== id);
  const target = sourceKey === targetKey ? [...remaining] : [...(current[targetKey] ?? [])];
  const index = beforeId ? target.findIndex((candidate) => candidate.id === beforeId) : -1;
  target.splice(index < 0 ? target.length : index, 0, {
    ...group,
    sourceProjectKey: group.sourceProjectKey ?? sourceKey,
  });
  return { ...current, [sourceKey]: remaining, [targetKey]: target };
}
