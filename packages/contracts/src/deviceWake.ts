import * as Schema from "effect/Schema";
import { EnvironmentId } from "./baseSchemas.ts";

export const DeviceWakeInput = Schema.Struct({ environmentId: EnvironmentId });
export const DeviceWakeResult = Schema.Struct({ queued: Schema.Literal(true) });
export class DeviceWakeError extends Schema.TaggedError<DeviceWakeError>()("DeviceWakeError", {
  reason: Schema.Literals(["configuration", "not_configured", "request_failed", "unavailable"]),
}) {
  override get message(): string {
    switch (this.reason) {
      case "configuration":
        return "Device wake configuration could not be read.";
      case "not_configured":
        return "Wake is not configured for this device.";
      case "request_failed":
        return "The device wake service could not be reached.";
      case "unavailable":
        return "The device wake service is unavailable or cooling down.";
    }
  }
}
