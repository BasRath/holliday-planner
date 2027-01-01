import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { selectEventDate } from "./events.steps.js";

const { Given, When, Then, After } = createBdd();
let context;
let localizedPage;
let credentials;
let team;

async function openContext(browser, locale) {
  if (context) await context.close();
  context = await browser.newContext({ locale });
  localizedPage = await context.newPage();
}

Given("an anonymous browser uses locale {string}", async ({ browser }, locale) => {
  await openContext(browser, locale);
});

Given("a browser with locale {string} has a team account", async ({ browser, baseURL }, locale) => {
  await openContext(browser, locale);
  credentials = { username: `u-${randomUUID()}`, email: `${randomUUID()}@example.test`,
    name: "Sam", password: "A-test-password-2026!" };
  expect((await context.request.post(`${baseURL}/api/register`, { data: credentials })).status()).toBe(201);
  const response = await context.request.post(`${baseURL}/api/teams`, { data: { name: "Language team" } });
  expect(response.status()).toBe(201);
  team = await response.json();
  await localizedPage.goto(`${baseURL}/?team=${team.id}`);
  await expect(localizedPage.getByRole("heading", { name: team.name, exact: true })).toBeVisible();
});

When("I open the localized planner", async ({ baseURL }) => {
  await localizedPage.goto(baseURL);
});

Then("the sign-in page uses {string} with button {string}", async ({}, language, button) => {
  await expect(localizedPage.locator("html")).toHaveAttribute("lang", language);
  await expect(localizedPage.getByRole("button", { name: button, exact: true })).toBeVisible();
  await expect(localizedPage.getByLabel(language === "en" ? "Username" : "Gebruikersnaam", { exact: true })).toBeVisible();
});

Then("the brand mark matches the interface language", async () => {
  const language = await localizedPage.locator("html").getAttribute("lang");
  await expect(localizedPage.locator(".brand-mark")).toHaveText(language === "en" ? "H" : "V");
});

When("I open the localized April calendar and a day editor", async () => {
  await localizedPage.getByLabel("Calendar month", { exact: true }).first().fill("2026-04");
  await localizedPage.locator('[data-date="2026-04-27"] .day-button').click();
});

When("I select the English remainder-of-year view", async () => {
  await localizedPage.getByRole("combobox", { name: "Calendar view", exact: true }).first().selectOption("year");
});

Then("the English calendar view controls are synchronized", async () => {
  await expect(localizedPage.getByRole("button", { name: "Previous month", exact: true })).toHaveCount(0);
  await expect(localizedPage.getByRole("button", { name: "Next month", exact: true })).toHaveCount(2);
  await expect(localizedPage.getByLabel("Calendar month", { exact: true })).toHaveCount(2);
  const selectors = localizedPage.getByRole("combobox", { name: "Calendar view", exact: true });
  await expect(selectors).toHaveCount(2);
  await expect(selectors.nth(0)).toHaveValue("year");
  await expect(selectors.nth(1)).toHaveValue("year");
  await expect(selectors.first()).toContainText("Remainder of year");
  await expect(selectors.first()).toContainText("Month");
  await expect(selectors.first()).toContainText("Current weeks");
});

Then("calendar navigation, holidays and absence options are in English", async () => {
  await expect(localizedPage.getByRole("button", { name: "Next month", exact: true }).first()).toBeVisible();
  await expect(localizedPage.locator('th[data-date="2026-04-27"]')).toContainText("King's Day");
  await expect(localizedPage.getByRole("dialog", { name: "Edit day", exact: true })).toBeVisible();
  await expect(localizedPage.getByLabel("Day status", { exact: true })).toContainText("Vacation");
  await expect(localizedPage.getByLabel("Day status", { exact: true })).toContainText("Part-time");
  await expect(localizedPage.locator("#day-editor-date")).toHaveText("Monday, 27 April 2026");
});

When("I add an event through the English events page", async ({ baseURL }) => {
  await localizedPage.goto(`${baseURL}/events?team=${team.id}`);
  await localizedPage.getByLabel("Events year", { exact: true }).fill("2026");
  await localizedPage.getByLabel("Event name", { exact: true }).fill("Company day");
  await selectEventDate(localizedPage, "event-date", "2026-06-10");
  await selectEventDate(localizedPage, "event-end-date", "2026-06-10");
  await localizedPage.getByRole("button", { name: "Add event", exact: true }).click();
});

When("I choose an event date using English dropdowns and the keyboard", async ({ baseURL }) => {
  await localizedPage.goto(`${baseURL}/events?team=${team.id}`);
  await localizedPage.getByLabel("Events year", { exact: true }).fill("2028");
  await localizedPage.getByLabel("Events year", { exact: true }).press("Tab");
  const picker = localizedPage.getByRole("group", { name: "Event start date", exact: true });
  const month = picker.getByRole("combobox", { name: "Month", exact: true });
  await month.focus();
  await month.press("f");
  await month.press("Tab");
  const day = picker.getByRole("combobox", { name: "Day", exact: true });
  await day.focus();
  await day.press("2");
  await day.press("9");
  await day.press("Tab");
});

Then("the English event date controls show the chosen day and month with a fixed year", async () => {
  const picker = localizedPage.getByRole("group", { name: "Event start date", exact: true });
  await expect(picker.getByRole("combobox", { name: "Month", exact: true })).toHaveValue("2");
  await expect(picker.getByRole("combobox", { name: "Month", exact: true }).locator("option:checked")).toHaveText("February");
  await expect(picker.getByRole("combobox", { name: "Day", exact: true })).toHaveValue("29");
  await expect(picker.getByLabel("Year", { exact: true })).toHaveValue("2028");
  await expect(localizedPage.locator("#event-date")).toHaveValue("2028-02-29");
  await expect(localizedPage.locator("#event-end-date")).toHaveValue("2028-02-29");
});

Then("event controls, dates and confirmation are in English", async () => {
  await expect(localizedPage.getByRole("status")).toHaveText("Event added.");
  await expect(localizedPage.locator("#events-list time")).toHaveText("10 June 2026");
  await expect(localizedPage.getByRole("button", { name: "Remove event Company day", exact: true })).toBeVisible();
});

async function openProfile(baseURL) {
  await localizedPage.goto(`${baseURL}/profile?team=${team.id}`);
  await expect(localizedPage.locator("#profile-name")).toHaveValue("Sam");
}

When("I save profile language {string}", async ({ baseURL }, language) => {
  await openProfile(baseURL);
  await localizedPage.locator("#profile-language").selectOption(language);
  await localizedPage.locator("#profile-form button").click();
});

Given("the account has saved language {string}", async ({ baseURL }, language) => {
  const response = await context.request.patch(`${baseURL}/api/teams/${team.id}/profile`,
    { data: { name: credentials.name, language } });
  expect(response.status()).toBe(200);
});

Then("the profile and calendar use saved language {string}", async ({ baseURL }, language) => {
  await expect(localizedPage.locator("html")).toHaveAttribute("lang", language);
  await expect(localizedPage.locator(".brand-mark")).toHaveText(language === "en" ? "H" : "V");
  await openProfile(baseURL);
  await expect(localizedPage.getByRole("heading", { name: language === "en" ? "My profile" : "Mijn profiel", exact: true })).toBeVisible();
  await expect(localizedPage.getByLabel(language === "en" ? "Language" : "Taal", { exact: true })).toBeVisible();
  await localizedPage.goto(`${baseURL}/?team=${team.id}`);
  await expect(localizedPage.getByRole("button", { name: language === "en" ? "Next month" : "Volgende maand", exact: true }).first()).toBeVisible();
});

Then("the language preference survives reloading", async () => {
  const language = await localizedPage.locator("html").getAttribute("lang");
  await localizedPage.reload();
  await expect(localizedPage.locator("html")).toHaveAttribute("lang", language);
  await expect(localizedPage.getByRole("heading", { name: team.name, exact: true })).toBeVisible();
});

When("I sign in from another browser with locale {string}", async ({ browser, baseURL }, locale) => {
  await openContext(browser, locale);
  await localizedPage.goto(`${baseURL}/profile?team=${team.id}`);
  await localizedPage.locator("#username").fill(credentials.username);
  await localizedPage.locator("#password").fill(credentials.password);
  await localizedPage.locator("#auth-submit").click();
  await expect(localizedPage.locator("#profile-name")).toHaveValue(credentials.name);
});

Then("the stored preference follows the browser", async ({ baseURL }) => {
  const response = await context.request.get(`${baseURL}/api/me`);
  expect((await response.json()).user.language).toBeNull();
});

When("I submit incorrect credentials in the localized planner", async ({ baseURL }) => {
  await localizedPage.goto(baseURL);
  await localizedPage.getByLabel("Username", { exact: true }).fill("unknown-user");
  await localizedPage.getByLabel("Password", { exact: true }).fill("A-wrong-password!");
  await localizedPage.getByRole("button", { name: "Sign in", exact: true }).click();
});

Then("the sign-in error is displayed in English", async () => {
  await expect(localizedPage.getByRole("alert")).toHaveText("Invalid username or password.");
});

When("saving an English profile preference fails", async ({ baseURL }) => {
  await openProfile(baseURL);
  await localizedPage.locator("#profile-language").selectOption("en");
  await localizedPage.route("**/api/teams/*/profile", (route) => route.abort("connectionrefused"));
  await localizedPage.locator("#profile-form button").click();
});

Then("the Dutch interface shows the save error without changing the stored preference", async ({ baseURL }) => {
  await expect(localizedPage.locator("html")).toHaveAttribute("lang", "nl");
  await expect(localizedPage.getByRole("alert")).toContainText("Geen verbinding met de server.");
  expect((await (await context.request.get(`${baseURL}/api/me`)).json()).user.language).toBeNull();
});

After(async () => {
  if (context) await context.close();
  context = undefined;
  localizedPage = undefined;
});
