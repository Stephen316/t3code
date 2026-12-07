import { getClientSettings, subscribeClientSettings } from "./hooks/useSettings";

export function startSpotifyBackground(): () => void {
  const read = window.desktopBridge?.getSpotifyArtwork;
  if (!read || window.desktopBridge?.getClientPlatform() !== "darwin") return () => {};
  const root = document.documentElement;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let enabled = false;
  let stopped = false;
  const clear = () => {
    root.removeAttribute("data-spotify-background");
    root.style.removeProperty("--spotify-background-image");
  };
  const poll = async (version: number) => {
    const artwork = await read().catch(() => null);
    if (stopped || version !== generation) return;
    if (artwork === null) clear();
    else {
      root.style.setProperty("--spotify-background-image", `url(${JSON.stringify(artwork)})`);
      root.setAttribute("data-spotify-background", "");
    }
    timer = setTimeout(() => {
      void poll(version);
    }, 5000);
  };
  const sync = () => {
    const next = getClientSettings().spotifyAlbumBackground && !document.hidden;
    if (next === enabled) return;
    enabled = next;
    generation++;
    clearTimeout(timer);
    if (enabled) void poll(generation);
    else clear();
  };
  const unsubscribe = subscribeClientSettings(sync);
  document.addEventListener("visibilitychange", sync);
  sync();
  return () => {
    stopped = true;
    generation++;
    clearTimeout(timer);
    unsubscribe();
    document.removeEventListener("visibilitychange", sync);
    clear();
  };
}
