import { DeviceWakeError } from "@t3tools/contracts/deviceWake";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Context from "effect/Context";
import * as Config from "effect/Config";
import * as Option from "effect/Option";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as ServerConfig from "../config.ts";

const WakeConfiguration = Schema.Array(
  Schema.Struct({
    environmentId: EnvironmentId,
    url: Schema.String,
    token: Schema.String.check(Schema.isMinLength(32)),
    serviceToken: Schema.optionalKey(Schema.String),
  }),
);
const decodeConfiguration = Schema.decodeUnknownSync(WakeConfiguration);
export function decodeWakeConfiguration(raw: string) {
  const devices = decodeConfiguration(JSON.parse(raw));
  if (new Set(devices.map((device) => device.environmentId)).size !== devices.length)
    throw new Error("Duplicate wake targets");
  for (const device of devices) {
    const url = new URL(device.url);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
      throw new Error("Wake endpoints must use HTTPS without URL credentials or query parameters");
  }
  return devices;
}

export class DeviceWake extends Context.Service<
  DeviceWake,
  {
    readonly targets: Effect.Effect<ReadonlyArray<EnvironmentId>, DeviceWakeError>;
    readonly wake: (
      environmentId: EnvironmentId,
    ) => Effect.Effect<{ queued: true }, DeviceWakeError>;
  }
>()("t3/environment/DeviceWake") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const client = yield* HttpClient.HttpClient;
  const configuredFile = yield* Config.option(Config.String("T3_DEVICE_WAKE_CONFIG")).pipe(
    Effect.orDie,
  );
  const file = Option.getOrElse(configuredFile, () =>
    path.join(config.stateDir, "device-wake.json"),
  );
  const read = Effect.gen(function* () {
    if (!(yield* fs.exists(file))) return [];
    const raw = yield* fs.readFileString(file);
    return yield* Effect.try({
      try: () => decodeWakeConfiguration(raw),
      catch: () => new DeviceWakeError({ reason: "configuration" }),
    });
  }).pipe(
    // oxlint-disable-next-line t3code/require-error-cause -- a schema failure may contain wake credentials, which must stay off the wire
    Effect.mapError(() => new DeviceWakeError({ reason: "configuration" })),
  );
  const wake = Effect.fn("DeviceWake.wake")(function* (environmentId: EnvironmentId) {
    const device = (yield* read).find((candidate) => candidate.environmentId === environmentId);
    if (!device) return yield* new DeviceWakeError({ reason: "not_configured" });
    const response = yield* client
      .execute(
        HttpClientRequest.post(device.url).pipe(
          HttpClientRequest.setHeaders({
            Authorization: `Bearer ${device.token}`,
            "User-Agent": "T3-Code-Device-Wake/1.0",
            ...(device.serviceToken
              ? { "OAI-Sites-Authorization": `Bearer ${device.serviceToken}` }
              : {}),
          }),
        ),
      )
      .pipe(
        Effect.timeout("10 seconds"),
        // oxlint-disable-next-line t3code/require-error-cause -- the request includes the private endpoint and authorization headers
        Effect.mapError(() => new DeviceWakeError({ reason: "request_failed" })),
      );
    if (response.status !== 202) return yield* new DeviceWakeError({ reason: "unavailable" });
    return { queued: true } as const;
  });
  return DeviceWake.of({
    targets: read.pipe(Effect.map((devices) => devices.map((device) => device.environmentId))),
    wake,
  });
});
export const layer = Layer.effect(DeviceWake, make).pipe(
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { redirect: "error" })),
);
