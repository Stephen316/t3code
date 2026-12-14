import { expect, it, vi } from "vite-plus/test";

const settings = vi.hoisted(() => ({ enabled: true, blur: 6, changed: () => {} }));
vi.mock(
  import("./hooks/useSettings"),
  () =>
    ({
      getClientSettings: () => ({
        spotifyAlbumBackground: settings.enabled,
        spotifyBackgroundBlur: settings.blur,
      }),
      subscribeClientSettings: (listener: () => void) => {
        settings.changed = listener;
        return () => {
          settings.changed = () => {};
        };
      },
    }) as never,
);
import { startSpotifyBackground } from "./spotifyBackground";

function setup() {
  vi.useFakeTimers();
  settings.enabled = true;
  settings.blur = 6;
  const properties = new Map<string, string>();
  const attributes = new Set<string>();
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    documentElement: {
      style: {
        setProperty: (key: string, value: string) => properties.set(key, value),
        removeProperty: (key: string) => properties.delete(key),
      },
      setAttribute: (key: string) => attributes.add(key),
      removeAttribute: (key: string) => attributes.delete(key),
    },
  });
  const read = vi.fn<() => Promise<string | null>>().mockResolvedValue("https://i.scdn.co/image/a");
  vi.stubGlobal(
    "Image",
    class {
      onload: (() => void) | null = null;
      set src(_value: string) {
        this.onload?.();
      }
    },
  );
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", {
    desktopBridge: { getClientPlatform: () => "darwin", getSpotifyArtwork: read },
  });
  const stop = startSpotifyBackground();
  return {
    read,
    doc,
    properties,
    attributes,
    [Symbol.dispose]() {
      stop();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    },
  };
}

it("follows track changes and clears paused or unavailable artwork", async () => {
  using t = setup();
  await vi.advanceTimersByTimeAsync(0);
  expect(t.properties.get("--spotify-background-image")).toContain("image/a");
  expect(t.properties.get("--spotify-background-blur")).toBe("6px");
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.attributes.has("data-spotify-background-fading")).toBe(false);
  settings.blur = 0;
  settings.changed();
  expect(t.properties.get("--spotify-background-blur")).toBe("0px");
  t.read.mockResolvedValue("https://i.scdn.co/image/b");
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.properties.get("--spotify-background-image")).toContain("image/b");
  expect(t.properties.get("--spotify-background-previous-image")).toContain("image/a");
  expect(t.attributes.has("data-spotify-background-fading")).toBe(true);
  await vi.advanceTimersByTimeAsync(800);
  expect(t.properties.has("--spotify-background-previous-image")).toBe(false);
  expect(t.attributes.has("data-spotify-background-fading")).toBe(false);
  t.read.mockResolvedValue(null);
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.attributes.size).toBe(0);
  expect(t.properties.has("--spotify-background-image")).toBe(false);
});

it("ignores in-flight results after disable and suspends while hidden", async () => {
  using t = setup();
  await vi.advanceTimersByTimeAsync(0);
  let finish: (value: string) => void = () => {};
  t.read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await vi.advanceTimersByTimeAsync(5000);
  settings.enabled = false;
  settings.changed();
  finish("https://i.scdn.co/image/stale");
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.properties.has("--spotify-background-image")).toBe(false);
  settings.enabled = true;
  settings.changed();
  await vi.advanceTimersByTimeAsync(0);
  expect(t.properties.has("--spotify-background-image")).toBe(true);
  t.doc.hidden = true;
  t.doc.dispatchEvent(new Event("visibilitychange"));
  t.read.mockClear();
  await vi.advanceTimersByTimeAsync(15000);
  expect(t.read).not.toHaveBeenCalled();
  expect(t.properties.has("--spotify-background-image")).toBe(false);
  t.doc.hidden = false;
  t.doc.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
  expect(t.properties.has("--spotify-background-image")).toBe(true);
});

it("keeps the previous background if the next cover fails to load", async () => {
  using t = setup();
  await vi.advanceTimersByTimeAsync(0);
  vi.stubGlobal(
    "Image",
    class {
      onerror: (() => void) | null = null;
      set src(_value: string) {
        this.onerror?.();
      }
    },
  );
  t.read.mockResolvedValue("https://i.scdn.co/image/broken");
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.properties.get("--spotify-background-image")).toContain("image/a");
  expect(t.attributes.has("data-spotify-background-fading")).toBe(false);
  settings.enabled = false;
  settings.changed();
  await vi.advanceTimersByTimeAsync(5000);
  expect(t.attributes.size).toBe(0);
});
