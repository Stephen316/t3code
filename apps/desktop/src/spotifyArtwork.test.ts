import { expect, it } from "vite-plus/test";
import { spotifyArtworkUrl } from "./spotifyArtwork.ts";

it("accepts Spotify cover URLs and rejects executable or unrelated URLs", () => {
  expect(spotifyArtworkUrl("https://i.scdn.co/image/abc\n")).toBe("https://i.scdn.co/image/abc");
  for (const value of [
    "",
    "not a url",
    "http://i.scdn.co/image/a",
    "javascript:alert(1)",
    "https://example.com/a",
    "https://i.scdn.co.evil.com/a",
    "https://user@i.scdn.co/a",
  ]) {
    expect(spotifyArtworkUrl(value)).toBeNull();
  }
});
