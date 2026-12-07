import { describe, expect, it } from "vite-plus/test";
import { decodeWakeConfiguration } from "./DeviceWake.ts";

const target = {
  environmentId: "11111111-1111-4111-8111-111111111111",
  url: "https://wake.example/api/wake",
  token: "x".repeat(64),
  serviceToken: "private-service",
};
describe("device wake configuration", () => {
  it("maps explicit saved environment identities to private HTTPS wake endpoints", () => {
    expect(decodeWakeConfiguration(JSON.stringify([target]))).toEqual([target]);
    expect(decodeWakeConfiguration("[]")).toEqual([]);
  });
  it.each([
    "http://wake.example/api/wake",
    "https://secret@wake.example/api/wake",
    "https://wake.example/api/wake?token=secret",
    "https://wake.example/api/wake#secret",
  ])("refuses unsafe endpoint %s", (url) => {
    expect(() => decodeWakeConfiguration(JSON.stringify([{ ...target, url }]))).toThrow();
  });
  it("refuses ambiguous targets and missing application credentials", () => {
    expect(() => decodeWakeConfiguration(JSON.stringify([target, target]))).toThrow();
    expect(() => decodeWakeConfiguration(JSON.stringify([{ ...target, token: "" }]))).toThrow();
  });
});
