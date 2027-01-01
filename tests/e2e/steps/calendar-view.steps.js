import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";

const { Given, When, Then } = createBdd();

When("I select calendar view {string} using {string} controls", async ({ page }, view, position) => {
  const group = page.getByRole("group", { name: position === "above" ? "Kalendernavigatie boven" : "Kalendernavigatie onder" });
  await group.getByRole("combobox", { name: "Kalenderweergave", exact: true }).selectOption(view);
});

Then("both calendar view selectors show {string}", async ({ page }, view) => {
  const selectors = page.getByRole("combobox", { name: "Kalenderweergave", exact: true });
  await expect(selectors).toHaveCount(2);
  await expect(selectors.nth(0)).toHaveValue(view);
  await expect(selectors.nth(1)).toHaveValue(view);
});

Then("the year calendar contains {int} weeks from {string} through {string}", async ({ page }, weeks, first, last) => {
  const dates = [];
  for (const date = new Date(`${first}T00:00:00Z`); date <= new Date(`${last}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + 1)) {
    dates.push(date.toISOString().slice(0, 10));
  }
  await expect(page.locator(".calendar-week")).toHaveCount(weeks);
  await expect(page.locator(".calendar-day-header")).toHaveCount(dates.length);
  expect(await page.locator(".calendar-day-header").evaluateAll((headings) =>
    headings.map((heading) => heading.dataset.date))).toEqual(dates);
  const starts = await page.locator(".calendar-week").evaluateAll((sections) => sections.map((section) => section.dataset.weekStart));
  expect(starts.every((date) => new Date(`${date}T00:00:00Z`).getUTCDay() === 1)).toBe(true);
  await expect(page.locator('tr[data-member-name="Sam"]')).toHaveCount(weeks);
  await expect(page.locator('tr[data-member-name="Sam"] .member-day')).toHaveCount(dates.length);
});

Given("a team event is scheduled on {string}", async ({ page }, date) => {
  const teamId = new URL(page.url()).searchParams.get("team");
  const response = await page.request.post(`/api/teams/${teamId}/events`, { data: { name: "Teamdag", date } });
  expect(response.status()).toBe(201);
  await page.reload();
  await expect(page.locator("#planner")).toBeVisible();
});
