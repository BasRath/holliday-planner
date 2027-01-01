import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";
import { selectEventDate } from "./events.steps.js";

const { When, Then } = createBdd();
const pickerId = (position) => position === "start" ? "event-date" : "event-end-date";

When("I choose event date {string} for {string}", async ({ page }, date, position) => {
  await selectEventDate(page, pickerId(position), date);
});

When("I choose event month {string} for {string}", async ({ page }, month, position) => {
  await page.locator(`#${pickerId(position)}-picker [data-date-month]`).selectOption(month);
});

When("I choose event month {string} in both date pickers", async ({ page }, month) => {
  for (const id of ["event-date", "event-end-date"]) {
    await page.locator(`#${id}-picker [data-date-month]`).selectOption(month);
  }
});

Then("both event date pickers show fixed year {string}", async ({ page }, year) => {
  for (const id of ["event-date", "event-end-date"]) {
    const picker = page.locator(`#${id}-picker`);
    await expect(picker.getByRole("combobox")).toHaveCount(2);
    await expect(picker.locator("[data-date-year]")).toHaveValue(year);
    await expect(picker.locator("[data-date-year]")).toHaveAttribute("readonly", "");
  }
});

Then("both event dates have no selected day or month", async ({ page }) => {
  for (const id of ["event-date", "event-end-date"]) {
    await expect(page.locator(`#${id}-picker [data-date-month]`)).toHaveValue("");
    await expect(page.locator(`#${id}-picker [data-date-day]`)).toHaveValue("");
    await expect(page.locator(`#${id}`)).toHaveValue("");
  }
});

Then("both event day dropdowns contain exactly {int} days", async ({ page }, days) => {
  const expected = ["", ...Array.from({ length: days }, (_, index) => String(index + 1))];
  for (const id of ["event-date", "event-end-date"]) {
    expect(await page.locator(`#${id}-picker [data-date-day] option`).evaluateAll((options) =>
      options.map((option) => option.value))).toEqual(expected);
  }
});

Then("the start date has no selected day and contains exactly {int} days", async ({ page }, days) => {
  await expect(page.locator("#event-date-picker [data-date-day]")).toHaveValue("");
  await expect(page.locator("#event-date-picker [data-date-day] option")).toHaveCount(days + 1);
  await expect(page.locator("#event-date")).toHaveValue("");
});

Then("an incomplete event date cannot be submitted", async ({ page }) => {
  await page.getByLabel("Naam evenement").fill("Onvolledig");
  await page.getByRole("button", { name: "Evenement toevoegen", exact: true }).click();
  expect(await page.locator("#event-date-picker [data-date-day]").evaluate((input) => input.validity.valueMissing)).toBe(true);
  await expect(page.locator("#events-list li")).toHaveCount(0);
});

Then("the end date reports that it cannot precede the start date", async ({ page }) => {
  await page.getByLabel("Naam evenement").fill("Ongeldig");
  await page.getByRole("button", { name: "Evenement toevoegen", exact: true }).click();
  const message = await page.locator("#event-end-date-picker [data-date-day]").evaluate((input) => input.validationMessage);
  expect(message).toBe("De einddatum mag niet voor de begindatum liggen.");
});

Then("no event has been saved", async ({ page }) => {
  await expect(page.locator("#events-list li")).toHaveCount(0);
  const path = `/api/teams/${new URL(page.url()).searchParams.get("team")}`;
  expect((await (await page.request.get(path)).json()).events).toEqual([]);
});

Then("the event date controls have no validation errors", async ({ page }) => {
  for (const id of ["event-date", "event-end-date"]) {
    expect(await page.locator(`#${id}-picker [data-date-day]`).evaluate((input) => input.checkValidity())).toBe(true);
  }
});

Then("the event end date remains {string}", async ({ page }, date) => {
  await expect(page.locator("#event-end-date")).toHaveValue(date);
  await expect(page.locator("#event-end-date-picker [data-date-day]")).toHaveValue(String(Number(date.slice(8))));
  await expect(page.locator("#event-end-date-picker [data-date-month]")).toHaveValue(String(Number(date.slice(5, 7))));
});

Then("the event date controls fit the viewport", async ({ page }) => {
  for (const id of ["event-date", "event-end-date"]) {
    const box = await page.locator(`#${id}-picker`).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
