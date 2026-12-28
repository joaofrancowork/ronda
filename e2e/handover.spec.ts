import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const problems = async (page: Page) => {
  // Day turns into night slowly, and a colour halfway there says nothing about contrast.
  await page.waitForFunction(() => document.getAnimations().length === 0);
  return (await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => [
    id,
    nodes[0]?.html,
  ]);
};

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(heading(page)).toHaveText("3 of 8 handovers signed", { timeout: 20_000 });
});

test("goes from one shift to the next", async ({ page }) => {
  await button(page, "Sign handover").click();
  await expect(heading(page)).toHaveText("4 of 8 handovers signed");
  await expect(button(page, "Accept handover")).toHaveCount(0);

  await button(page, "Tiago, night nurse").click();
  await expect(heading(page)).toHaveText("0 of 8 handovers accepted");
  await button(page, "Accept handover").click();
  await expect(heading(page)).toHaveText("1 of 8 handovers accepted");
  await expect(page.getByText("Signed by Marta Vale, accepted by you.")).toBeVisible();
});

test("shows what the ward needs before a bed is opened", async ({ page }) => {
  const figure = (name: string) => page.locator("dl > div").filter({ hasText: name });
  await expect(figure("Shift changes in")).toContainText("40 min");
  await expect(figure("Needs urgent review")).toContainText("Bed 4");
  await expect(figure("Late")).toContainText("Since 18:30");
  await expect(page.getByText("Allergy: penicillin")).toBeVisible();
});

test("does not let the next shift sign for this one", async ({ page }) => {
  await button(page, "Tiago, night nurse").click();
  await expect(page.getByText("You can accept it when the day nurse has signed it.")).toBeVisible();
  await expect(button(page, "Sign handover")).toHaveCount(0);
  await expect(button(page, /^Edit$/)).toHaveCount(0);
});

test("refuses a dose that is not in the record", async ({ page }) => {
  await button(page, /^Had Levofloxacin/).click();
  await button(page, /^Edit$/).click();
  const text = page.getByRole("textbox", { name: "Sentence" });
  await text.fill("Had Levofloxacin 500 mg at 09:15.");
  await button(page, "Save sentence").click();
  await expect(page.getByRole("status").last()).toContainText(
    "500 is not in the part of the record",
  );
  await text.fill("Had Levofloxacin 750 mg at 09:15.");
  await button(page, "Save sentence").click();
  await expect(page.getByRole("status").last()).toHaveText("Sentence changed.");
});

test("does not let an allergy be left out", async ({ page }) => {
  await button(page, /Allergic to penicillin/).click();
  await button(page, "Remove").click();
  await expect(page.getByRole("heading", { name: "Left out" })).toBeVisible();
  await expect(button(page, "Sign handover")).toBeDisabled();
  await button(page, "Add Allergic to penicillin").click();
  await expect(button(page, "Sign handover")).toBeEnabled();
});

test("asks for a new draft when something is recorded", async ({ page }) => {
  await button(page, /^Done.*Take blood cultures/).click();
  await expect(page.getByText("Something was recorded after this was written.")).toBeVisible();
  await button(page, "Write a new draft").click();
  await expect(button(page, /^Late:/)).toHaveCount(0);
});

test("records vital signs", async ({ page }) => {
  await button(page, "Record vital signs").click();
  for (const [label, value] of [
    ["Breaths", "18"],
    ["Oxygen", "96"],
    ["Blood pressure", "120"],
    ["Pulse", "80"],
    ["Temperature", "37.2"],
  ] as const) {
    await page.getByRole("spinbutton", { name: label }).fill(value);
  }
  expect(await problems(page)).toEqual([]);
  await button(page, "Record").click();
  await expect(page.getByRole("status").last()).toHaveText("Vital signs recorded.");
});

test("has no detectable accessibility problems, by day or by night", async ({ page }) => {
  expect(await problems(page)).toEqual([]);
  await button(page, "Tiago, night nurse").click();
  await expect(heading(page)).toContainText("accepted");
  expect(await problems(page)).toEqual([]);
});
