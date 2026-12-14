import { getClientSettings, subscribeClientSettings } from "./hooks/useSettings";

export function startSpotifyBackground(): () => void {
  const read = window.desktopBridge?.getSpotifyArtwork;
  if (!read || window.desktopBridge?.getClientPlatform() !== "darwin") return () => {};
  const root = document.documentElement;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fadeTimer: ReturnType<typeof setTimeout> | undefined;
  let currentArtwork: string | null = null;
  let enabled = false;
  let stopped = false;
  const finishFade = () => {
    clearTimeout(fadeTimer);
    root.removeAttribute("data-spotify-background-fading");
    root.style.removeProperty("--spotify-background-previous-image");
  };
  const clear = () => {
    finishFade();
    currentArtwork = null;
    root.removeAttribute("data-spotify-background");
    root.style.removeProperty("--spotify-background-image");
  };
  const poll = async (version: number) => {
    const artwork = await read().catch(() => null);
    if (stopped || version !== generation) return;
    if (artwork !== null && artwork !== currentArtwork) {
      const loaded = await new Promise<boolean>((resolve) => {
        const image = new Image();
        image.onload = () => resolve(true);
        image.onerror = () => resolve(false);
        image.src = artwork;
      });
      if (!loaded) {
        if (!stopped && version === generation) {
          timer = setTimeout(() => void poll(version), 5000);
        }
        return;
      }
    }
    if (stopped || version !== generation) return;
    if (artwork === null) clear();
    else if (artwork !== currentArtwork) {
      finishFade();
      if (currentArtwork !== null) {
        root.style.setProperty(
          "--spotify-background-previous-image",
          `url(${JSON.stringify(currentArtwork)})`,
        );
        root.setAttribute("data-spotify-background-fading", "");
        fadeTimer = setTimeout(finishFade, 800);
      }
      currentArtwork = artwork;
      root.style.setProperty("--spotify-background-image", `url(${JSON.stringify(artwork)})`);
      root.setAttribute("data-spotify-background", "");
    }
    timer = setTimeout(() => {
      void poll(version);
    }, 5000);
  };
  const sync = () => {
    const settings = getClientSettings();
    root.style.setProperty("--spotify-background-blur", `${settings.spotifyBackgroundBlur}px`);
    const next = settings.spotifyAlbumBackground && !document.hidden;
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
    root.style.removeProperty("--spotify-background-blur");
    unsubscribe();
    document.removeEventListener("visibilitychange", sync);
    clear();
  };
}
