# Device wake

The web and Electron New Chat toolbar includes a device picker. Selecting an offline device requests wake immediately. Saved devices remain selectable while offline. Cancel preserves the draft. Sending to an offline device wakes it and automatically submits the retained message after reconnection. Editing the draft or leaving the chat while it wakes cancels automatic submission. A successful wake request is not proof of boot: the client waits up to two minutes for the target T3 connection.

Link the Windows environment in Settings → Labs → Linked environments before configuring wake. Use its saved environment UUID, not a display name. Run T3 Code and Tailscale on Windows at startup; GUI apps require a signed-in Windows session.

On a connected broker such as the Mac, set `T3_DEVICE_WAKE_CONFIG` to a private JSON file, or create `device-wake.json` in that T3 server’s state directory. Keep it outside source control with permissions restricted to the server user. The file contains an array:

```json
[
  {
    "environmentId": "11111111-1111-4111-8111-111111111111",
    "url": "https://your-relay.example/api/wake",
    "token": "replace-with-your-at-least-32-character-agent-token",
    "serviceToken": "optional-private-sites-service-token"
  }
]
```

Use the PC Power On relay AGENT_TOKEN for token. For a private Sites relay, serviceToken is its platform service credential. Omit serviceToken for other relays. The relay must return HTTP 202 when queued. HTTPS is required; redirects, URL credentials, query strings, and fragments are rejected. The broker sends credentials in request headers only.

The shared RPC API exposes `server.getDeviceWakeTargets` (read scope; IDs only) and `server.wakeDevice` (orchestration operate scope; `{ environmentId }` input). Wake requires an exact configured target ID and returns `{ queued: true }`. Errors exclude URLs and credentials. Existing deployments without these methods remain usable without wake capability.

The ESP32 and Windows hibernation receiver remain separate: wake uses the existing relay API; the Hibernate button becomes available when the Windows receiver checks in. Mobile-specific picker UI is not included; contracts and runtime wake support are shared.

Validation: focused configuration and reconnect tests cover unsafe endpoints, duplicate identities, API failure, cancellation, connection readiness, and subscription cleanup. Physical wake and Windows startup still require testing with the linked PC and private broker configuration.
