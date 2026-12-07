import { describe, expect, it, vi } from "vite-plus/test";
import { wakeAndWaitForDevice } from "./wakeDevice.ts";

function fixture() {
  let ready = false;
  const listeners = new Set<() => void>();
  const subscribed = Promise.withResolvers<void>();
  const controller = new AbortController();
  const wake = vi.fn(async () => {});
  const retry = vi.fn(async () => {});
  return {
    controller,
    wake,
    retry,
    listeners,
    subscribed,
    connect() {
      ready = true;
      for (const listener of listeners) listener();
    },
    start() {
      return wakeAndWaitForDevice({
        wake,
        retry,
        ready: () => ready,
        subscribe: (listener) => {
          listeners.add(listener);
          subscribed.resolve();
          return () => {
            listeners.delete(listener);
          };
        },
        signal: controller.signal,
      });
    },
  };
}
describe("wakeAndWaitForDevice", () => {
  it("does not wake an already connected device", async () => {
    const test = fixture();
    test.connect();
    await test.start();
    expect(test.wake).not.toHaveBeenCalled();
    expect(test.retry).not.toHaveBeenCalled();
  });
  it("waits for the existing runtime connection and removes its subscription", async () => {
    const test = fixture();
    const waiting = test.start();
    await test.subscribed.promise;
    expect(test.wake).toHaveBeenCalledOnce();
    test.connect();
    await waiting;
    expect(test.listeners.size).toBe(0);
  });
  it("cancels without leaving a connection listener", async () => {
    const test = fixture();
    const waiting = test.start();
    const rejected = expect(waiting).rejects.toThrow("cancelled");
    await test.subscribed.promise;
    test.controller.abort(new Error("cancelled"));
    await rejected;
    expect(test.listeners.size).toBe(0);
  });
  it("does not retry the runtime when the wake request fails", async () => {
    const test = fixture();
    test.wake.mockRejectedValueOnce(new Error("unavailable"));
    await expect(test.start()).rejects.toThrow("unavailable");
    expect(test.retry).not.toHaveBeenCalled();
    expect(test.listeners.size).toBe(0);
  });
  it("cleans up a failed runtime retry", async () => {
    const test = fixture();
    test.retry.mockRejectedValueOnce(new Error("removed"));
    await expect(test.start()).rejects.toThrow("removed");
    expect(test.listeners.size).toBe(0);
  });
  it("handles connection during subscription without leaking the listener", async () => {
    let stopped = false;
    let ready = false;
    await wakeAndWaitForDevice({
      wake: async () => {},
      retry: async () => {},
      ready: () => ready,
      signal: new AbortController().signal,
      subscribe: (listener) => {
        ready = true;
        listener();
        return () => {
          stopped = true;
        };
      },
    });
    expect(stopped).toBe(true);
  });
});
