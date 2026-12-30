import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

// Check running first: addressing a stopped application would launch Spotify.
const SPOTIFY_ARTWORK_SCRIPT = `
if application "Spotify" is not running then return ""
tell application "Spotify"
  if player state is not playing then return ""
  return artwork url of current track
end tell
`;

export function spotifyArtworkUrl(value: string): string | null {
  const url = URL.parse(value.trim());
  return url?.protocol === "https:" &&
    url.hostname === "i.scdn.co" &&
    url.username === "" &&
    url.password === "" &&
    url.port === ""
    ? url.href
    : null;
}

export const readSpotifyArtwork = Effect.fn("SpotifyArtwork.read")(function* () {
  if ((yield* HostProcess.Platform) !== "darwin") return null;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  return yield* spawner
    .string(
      ChildProcess.make("/usr/bin/osascript", ["-e", SPOTIFY_ARTWORK_SCRIPT], {
        stdin: "ignore",
        stderr: "ignore",
      }),
    )
    .pipe(
      Effect.timeout("5 seconds"),
      Effect.map(spotifyArtworkUrl),
      Effect.orElseSucceed(() => null),
    );
});
