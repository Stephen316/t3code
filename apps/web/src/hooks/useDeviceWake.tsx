import { useEffect, useRef, useState } from "react";
import { useGT } from "gt-react";
import { flushSync } from "react-dom";
import { AuthOrchestrationOperateScope, type EnvironmentId } from "@t3tools/contracts";
import { wakeAndWaitForDevice } from "@t3tools/client-runtime/connection";
import { useEnvironments, readEnvironment } from "../state/environments";
import { serverEnvironment } from "../state/server";
import { environmentCatalog } from "../connection/catalog";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { environmentPresentations } from "../state/presentation";
import { useAtomCommand } from "../state/use-atom-command";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useEnvironmentsWithScope } from "../state/session";
import { useStableCallback } from "./useStableCallback";
import { Button } from "../components/ui/button";
import {
  AlertDialog,
  AlertDialogPopup,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from "../components/ui/alert-dialog";

type StartRequest = {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly resolve: (ready: boolean) => void;
  readonly controller: AbortController;
  readonly phase: "confirm" | "starting";
  readonly error: string | null;
};

export function useDeviceWake(scope: string) {
  const gt = useGT();
  const { environments } = useEnvironments();
  const canOperate = useEnvironmentsWithScope(environments, AuthOrchestrationOperateScope);
  const connected = environments
    .filter(
      (environment) =>
        environment.connection.phase === "connected" && canOperate.has(environment.environmentId),
    )
    .map((environment) => environment.environmentId)
    .sort()
    .join("|");
  const getTargets = useAtomCommand(serverEnvironment.getDeviceWakeTargets, {
    reportFailure: false,
    reportDefect: false,
  });
  const wakeDevice = useAtomCommand(serverEnvironment.wakeDevice, { reportFailure: false });
  const retryNow = useAtomCommand(environmentCatalog.retryNow);
  const [brokers, setBrokers] = useState<ReadonlyMap<EnvironmentId, EnvironmentId>>(new Map());
  const [request, setRequest] = useState<StartRequest | null>(null);
  const current = useRef<StartRequest | null>(null);
  const loadTargets = useStableCallback(getTargets);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Synchronize wake capabilities with connected remote hosts; discard RPC replies after disconnect.
  useEffect(() => {
    let active = true;
    const hosts = connected ? (connected.split("|") as EnvironmentId[]) : [];
    void Promise.all(
      hosts.map(async (environmentId) => {
        try {
          const result = await loadTargets({ environmentId, input: {} });
          return { environmentId, targets: result._tag === "Success" ? result.value : [] };
        } catch {
          return { environmentId, targets: [] };
        }
      }),
    ).then((results) => {
      if (!active) return;
      const next = new Map<EnvironmentId, EnvironmentId>();
      for (const host of results)
        for (const target of host.targets)
          if (!next.has(target)) next.set(target, host.environmentId);
      setBrokers(next);
    });
    return () => {
      active = false;
    };
  }, [connected, loadTargets]);

  const cancel = useStableCallback(() => {
    current.current?.controller.abort();
    current.current?.resolve(false);
    current.current = null;
    setRequest(null);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Release the startup AbortController and pending promise when its owning chat changes or unmounts.
  useEffect(() => {
    if (!scope) return () => cancel();
    return () => cancel();
  }, [scope, cancel]);
  const begin = async (pending: StartRequest) => {
    const broker = brokers.get(pending.environmentId);
    if (!broker) return;
    setRequest({ ...pending, phase: "starting", error: null });
    try {
      await wakeAndWaitForDevice({
        wake: async () => {
          const result = await wakeDevice({
            environmentId: broker,
            input: { environmentId: pending.environmentId },
          });
          if (result._tag === "Failure") throw squashAtomCommandFailure(result);
        },
        retry: () => retryNow(pending.environmentId),
        ready: () => readEnvironment(pending.environmentId)?.connection.phase === "connected",
        subscribe: (listener) =>
          appAtomRegistry.subscribe(environmentPresentations.presentationsAtom, listener),
        signal: AbortSignal.any([pending.controller.signal, AbortSignal.timeout(120_000)]),
      });
      if (current.current !== pending || pending.controller.signal.aborted) return;
      current.current = null;
      // A retained send must read the reconnected environment from the new render.
      flushSync(() => setRequest(null));
      pending.resolve(true);
    } catch {
      if (current.current !== pending || pending.controller.signal.aborted) return;
      setRequest({
        ...pending,
        phase: "confirm",
        error: gt(
          "The device did not reconnect. Check that T3 Code and Tailscale are running, then try again.",
        ),
      });
    }
  };
  const start = (environmentId: EnvironmentId, confirm: boolean): Promise<boolean> => {
    if (readEnvironment(environmentId)?.connection.phase === "connected")
      return Promise.resolve(true);
    cancel();
    return new Promise((resolve) => {
      const pending: StartRequest = {
        environmentId,
        label: readEnvironment(environmentId)?.label ?? gt("Device"),
        resolve,
        controller: new AbortController(),
        phase: "confirm",
        error: brokers.has(environmentId)
          ? null
          : gt("Wake is not configured for this device on a connected host."),
      };
      current.current = pending;
      setRequest(pending);
      if (!confirm && brokers.has(environmentId)) void begin(pending);
    });
  };
  const dialog = (
    <AlertDialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
    >
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {request?.phase === "starting"
              ? gt("Starting {device}…", { device: request.label })
              : gt("Start device?")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {request?.phase === "starting"
              ? gt("Waiting for {device} to reconnect to T3 Code.", { device: request.label })
              : gt("{device} is offline. Start it now? Your message will stay in the draft.", {
                  device: request?.label ?? gt("Device"),
                })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {request?.error ? (
          <p role="alert" className="text-sm text-destructive">
            {request.error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <Button variant="outline" onClick={cancel}>
            {gt("Cancel")}
          </Button>
          <Button
            disabled={
              !request || request.phase === "starting" || !brokers.has(request.environmentId)
            }
            onClick={() => {
              if (current.current) void begin(current.current);
            }}
          >
            {request?.phase === "starting" ? gt("Starting…") : gt("Start device")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
  return {
    start,
    dialog,
    startingEnvironmentId: request?.phase === "starting" ? request.environmentId : null,
  };
}
