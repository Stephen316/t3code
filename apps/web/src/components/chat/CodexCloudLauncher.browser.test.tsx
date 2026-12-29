import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { CodexCloudLauncher } from "./CodexCloudLauncher";

it("keeps shell syntax out of a cloud terminal and resumes independently", async () => {
  const launch = vi.fn();
  await using screen = await render(<CodexCloudLauncher onLaunch={launch} />);
  const trigger = screen.getByRole("button", { name: "Codex Cloud" });
  await trigger.click();
  const start = page.getByRole("button", { name: "New session" });
  await start.click();
  expect(launch).toHaveBeenLastCalledWith("codex --cloud");
  await trigger.click();
  const input = page.getByRole("textbox");
  await input.fill("env; echo bad");
  await expect.element(start).toBeDisabled();
  await input.fill("env_123-abc");
  await start.click();
  expect(launch).toHaveBeenLastCalledWith("codex --cloud --env env_123-abc");
  await trigger.click();
  await page.getByRole("button", { name: "Resume session" }).click();
  expect(launch).toHaveBeenLastCalledWith("codex resume --cloud");
});
