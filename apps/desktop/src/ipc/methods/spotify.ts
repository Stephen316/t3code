import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { readSpotifyArtwork } from "../../spotifyArtwork.ts";
import * as DesktopIpc from "../DesktopIpc.ts";
import * as IpcChannels from "../channels.ts";

export const getSpotifyArtwork = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.GET_SPOTIFY_ARTWORK_CHANNEL,
  payload: Schema.Void,
  result: Schema.NullOr(Schema.String),
  handler: Effect.fn("desktop.ipc.spotify.getArtwork")(() => readSpotifyArtwork()),
});
