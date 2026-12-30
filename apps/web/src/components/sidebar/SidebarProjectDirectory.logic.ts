import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import { isLatestRunSettled } from "../../session-logic";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import {
  hasUnseenCompletion,
  resolveThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";

export function projectDirectoryCounts(
  threads: readonly EnvironmentThreadShell[],
  hidden: ReadonlySet<string>,
  delegated: ReadonlySet<string>,
  localVisits: Readonly<Record<string, string>>,
) {
  const counts = new Map<string, { live: number; waiting: number; complete: number }>();
  for (const thread of threads) {
    const key = scopedThreadKey({ environmentId: thread.environmentId, threadId: thread.id });
    if (
      thread.deletedAt !== null ||
      hidden.has(key) ||
      delegated.has(key) ||
      !isListedThreadLineage(thread.lineage)
    )
      continue;
    const projectKey = `${thread.environmentId}:${thread.projectId}`;
    const count = counts.get(projectKey) ?? { live: 0, waiting: 0, complete: 0 };
    const status = resolveThreadListStatus(thread);
    if (["waiting", "approval", "input", "action", "request"].includes(status)) count.waiting++;
    else if (threadRuntimeIsActive(thread.runtime)) count.live++;
    else if (
      thread.latestRun?.status === "completed" &&
      hasUnseenCompletion({
        ...thread,
        lastVisitedAt: resolveThreadLastVisitedAt(thread.lastVisitedAt, localVisits[key]),
      }) &&
      isLatestRunSettled(thread.latestRun, thread.runtime) &&
      !thread.hasPendingApprovals &&
      !thread.hasPendingUserInput
    )
      count.complete++;
    counts.set(projectKey, count);
  }
  return counts;
}
