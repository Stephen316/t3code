export function wakeAndWaitForDevice(input: {
  readonly wake: () => Promise<unknown>;
  readonly retry: () => Promise<unknown>;
  readonly ready: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  readonly signal: AbortSignal;
}): Promise<void> {
  return (async () => {
    input.signal.throwIfAborted();
    if (input.ready()) return;
    await input.wake();
    input.signal.throwIfAborted();
    if (input.ready()) return;
    await new Promise<void>((resolve, reject) => {
      let stop = () => {};
      let finished = false;
      const finish = (error?: unknown) => {
        if (finished) return;
        finished = true;
        stop();
        input.signal.removeEventListener("abort", abort);
        if (error !== undefined) reject(error);
        else resolve();
      };
      const abort = () => finish(input.signal.reason ?? new Error("Device startup cancelled"));
      const changed = () => {
        if (input.ready()) finish();
      };
      stop = input.subscribe(changed);
      if (finished) {
        stop();
        return;
      }
      input.signal.addEventListener("abort", abort, { once: true });
      if (input.signal.aborted) abort();
      else if (input.ready()) finish();
      else void Promise.resolve().then(input.retry).catch(finish);
    });
  })();
}
