import { expect } from "e2e";

import { test, WEB } from "./t3.ts";

test("A subproject chat opens in its own folder workspace", WEB, async ({ t3, app, screen }) => {
  await t3.project("College");
  await t3.open();
  await screen.getByRole("button", "College", { exact: true }).tap();
  await screen.getByRole("button", "New subproject").tap();
  await screen.getByRole("textbox", "Subproject name").fill("Chemistry");
  await screen.getByRole("button", "Save", { exact: true }).tap();
  await screen.getByRole("button", "New thread in Chemistry").tap();
  await expect(screen.getByRole("combobox").filter({ hasText: "Chemistry" })).toBeVisible();
  await app.screenshot("subproject-workspace");
});
