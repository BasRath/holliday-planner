import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const { When, Then } = createBdd();
let existingMembers;
let eventTeamPath;

async function openEvents(page) {
  if (new URL(page.url()).pathname !== "/events") {
    await page.getByRole("link", { name: "Evenementen", exact: true }).click();
  }
  await expect(page.getByRole("heading", { name: "Evenementen", exact: true })).toBeVisible();
}

async function selectYear(page, year) {
  await page.getByLabel("Evenementenjaar").fill(year);
  await page.getByLabel("Evenementenjaar").press("Tab");
}

export async function selectEventDate(page, id, date) {
  const [year, month, day] = date.split("-");
  const picker = page.locator(`#${id}-picker`);
  await expect(picker.locator("[data-date-year]")).toHaveValue(year);
  await picker.locator("[data-date-month]").selectOption(String(Number(month)));
  await picker.locator("[data-date-day]").selectOption(String(Number(day)));
}

export async function addEvent(page, name, date, endDate = date) {
  await openEvents(page);
  await selectYear(page, date.slice(0, 4));
  await page.getByLabel("Naam evenement").fill(name);
  await selectEventDate(page, "event-date", date);
  if (endDate === date) await expect(page.locator("#event-end-date")).toHaveValue(date);
  await selectEventDate(page, "event-end-date", endDate);
  await page.getByRole("button", { name: "Evenement toevoegen", exact: true }).click();
  await expect(page.locator(`#events-list li[data-date="${date}"]`).filter({ hasText: name })).toBeVisible();
}

export async function removeEvent(page, name) {
  await openEvents(page);
  await selectYear(page, "2026");
  const button = page.getByRole("button", { name: `Verwijder evenement ${name}`, exact: true });
  await button.click();
  await expect(button).toHaveCount(0);
}

When("I open the events page", async ({ page }) => openEvents(page));
When("I select event year {string}", async ({ page }, year) => selectYear(page, year));
When("I add the team event {string} on {string}", async ({ page }, name, date) => addEvent(page, name, date));
When("I add the team event {string} from {string} through {string}",
  async ({ page }, name, start, end) => addEvent(page, name, start, end));
When("I create the cross-year team event {string} from {string} through {string} through the API",
  async ({ page }, name, date, endDate) => {
    const path = `/api/teams/${new URL(page.url()).searchParams.get("team")}/events`;
    const response = await page.request.post(path, { data: { name, date, endDate } });
    expect(response.status()).toBe(201);
    await page.reload();
    await openEvents(page);
    await selectYear(page, date.slice(0, 4));
  });
When("I remove the team event {string}", async ({ page }, name) => removeEvent(page, name));

When("I reload the events page", async ({ page }) => {
  await page.reload();
  await expect(page.getByRole("heading", { name: "Evenementen", exact: true })).toBeVisible();
  await selectYear(page, "2026");
});

When("I return to the team calendar", async ({ page }) => {
  if (new URL(page.url()).pathname !== "/") {
    await page.getByRole("link", { name: "Teamkalender", exact: true }).click();
  }
  await expect(page.getByRole("heading", { name: "Teamkalender", exact: true })).toBeVisible();
});

Then("the events page defaults to year {string}", async ({ page }, year) => {
  await expect(page.getByLabel("Evenementenjaar")).toHaveValue(year);
  await expect(page.getByRole("link", { name: "Evenementen", exact: true })).toHaveAttribute("aria-current", "page");
});

Then("event management is separate from the calendar", async ({ page }) => {
  await expect(page.getByLabel("Kalendermaand").first()).toBeHidden();
  await page.getByRole("link", { name: "Teamkalender", exact: true }).click();
  await expect(page.getByLabel("Naam evenement")).toBeHidden();
  await openEvents(page);
});

Then("the event list contains only {string}", async ({ page }, name) => {
  await expect(page.locator("#events-list .event-name")).toHaveText([name]);
});
Then("the event list is ordered {string}", async ({ page }, names) => {
  await expect(page.locator("#events-list .event-name")).toHaveText(names.split(", "));
});
Then("the event list is empty", async ({ page }) => {
  await expect(page.locator("#events-list li")).toHaveCount(0);
  await expect(page.getByText("Geen evenementen in dit jaar.", { exact: true })).toBeVisible();
});

Then("the calendar date {string} names {string}", async ({ page }, date, name) => {
  await expect(page.locator(`.calendar-day-header[data-date="${date}"]`)).toContainText(name);
});

When("I remember the existing team registrations", async ({ page }) => {
  eventTeamPath = `/api/teams/${new URL(page.url()).searchParams.get("team")}`;
  existingMembers = (await (await page.request.get(eventTeamPath)).json()).members;
});
Then("the existing team registrations are unchanged", async ({ page }) => {
  expect((await (await page.request.get(eventTeamPath)).json()).members).toEqual(existingMembers);
});

Then("{string} is marked as an event for both members", async ({ page }, date) => {
  for (const member of ["Sam", "Taylor"]) {
    const cell = page.locator(`tr[data-member-name="${member}"] [data-date="${date}"]`);
    await expect(cell).toHaveText("Evenement");
    await expect(cell).toHaveCSS("background-color", "rgb(255, 240, 194)");
  }
});

Then("invalid event requests do not change the event list", async ({ page }) => {
  eventTeamPath = `/api/teams/${new URL(page.url()).searchParams.get("team")}`;
  const before = await (await page.request.get(eventTeamPath)).json();
  for (const data of [
    { name: "", date: "2026-06-10" },
    { name: "   ", date: "2026-06-10" },
    { name: "x".repeat(81), date: "2026-06-10" },
    { name: "Test", date: "2026-02-30" },
    { name: "Test", date: "2026-06-10", endDate: "2026-06-09" },
    { name: "Test", date: "2026-06-10", endDate: "2026-06-31" },
    { name: "Test", date: "2026-06-10", endDate: "" },
    { name: "Test", date: "2026-06-10", endDate: null },
  ]) {
    const response = await page.request.post(`${eventTeamPath}/events`, { data });
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toBeTruthy();
  }
  expect((await page.request.delete(`${eventTeamPath}/events/nonexistent`, { data: {} })).status()).toBe(404);
  expect(await (await page.request.get(eventTeamPath)).json()).toEqual(before);
});

Then("non-members cannot add or remove team events", async ({ browser, page, request }) => {
  const event = (await (await page.request.get(eventTeamPath)).json()).events[0];
  const addition = { name: "Ongeoorloofd", date: "2026-06-11" };
  expect((await request.post(`${eventTeamPath}/events`, { data: addition })).status()).toBe(401);
  expect((await request.delete(`${eventTeamPath}/events/${event.id}`, { data: {} })).status()).toBe(401);
  const context = await browser.newContext({ locale: "nl-NL" });
  try {
    const outsider = await context.request.post(new URL("/api/register", page.url()).href, {
      data: { username: `o-${randomUUID()}`, password: "A-test-password-2026!",
        email: `${randomUUID()}@example.test`, name: "Outsider" },
    });
    expect(outsider.status()).toBe(201);
    const url = new URL(eventTeamPath, page.url()).href;
    expect((await context.request.post(`${url}/events`, { data: addition })).status()).toBe(403);
    expect((await context.request.delete(`${url}/events/${event.id}`, { data: {} })).status()).toBe(403);
  } finally {
    await context.close();
  }
  await expect(page.locator("#events-list .event-name")).toHaveText(["Teamdag"]);
});

When("event creation fails", async ({ page }) => {
  await page.route("**/api/teams/*/events", (route) => route.abort("connectionrefused"));
  await page.getByLabel("Naam evenement").fill("Onopgeslagen");
  await selectEventDate(page, "event-date", "2026-06-11");
  await selectEventDate(page, "event-end-date", "2026-06-13");
  await page.getByRole("button", { name: "Evenement toevoegen", exact: true }).click();
});
Then("the events page keeps the unsaved event and shows an error", async ({ page }) => {
  await expect(page.getByRole("alert")).toContainText("Geen verbinding met de server.");
  await expect(page.getByLabel("Naam evenement")).toHaveValue("Onopgeslagen");
  await expect(page.locator("#event-date")).toHaveValue("2026-06-11");
  await expect(page.locator("#event-end-date")).toHaveValue("2026-06-13");
  await expect(page.locator("#events-list .event-name")).toHaveText(["Teamdag"]);
  await expect(page.getByRole("status", { includeHidden: true })).toBeEmpty();
});
When("event removal fails", async ({ page }) => {
  await page.route("**/api/teams/*/events/*", (route) => route.abort("connectionrefused"));
  await page.getByRole("button", { name: "Verwijder evenement Teamdag", exact: true }).click();
});
Then("the saved event remains in the list with an error", async ({ page }) => {
  await expect(page.getByRole("alert")).toContainText("Geen verbinding met de server.");
  await expect(page.locator("#events-list .event-name")).toHaveText(["Teamdag"]);
  await expect(page.getByRole("status", { includeHidden: true })).toBeEmpty();
});

Then("the event {string} lists dates {string} and {string}", async ({ page }, name, start, end) => {
  const item = page.locator("#events-list li").filter({ hasText: name });
  expect(await item.locator("time").evaluateAll((dates) => dates.map((date) => date.dateTime)))
    .toEqual([start, end]);
});

Then("the event {string} marks every date from {string} through {string}", async ({ page }, name, start, end) => {
  for (const day = new Date(`${start}T00:00:00Z`); day <= new Date(`${end}T00:00:00Z`); day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    await expect(page.locator(`.calendar-day-header[data-date="${date}"]`)).toContainText(name);
    const cell = page.locator(`.editable-day[data-date="${date}"]`);
    await expect(cell).toHaveText(/^(Evenement|Feestdag)$/);
    await expect(cell).toHaveCSS("background-color", "rgb(255, 240, 194)");
  }
});

Then("the event {string} does not mark {string} or {string}", async ({ page }, name, before, after) => {
  for (const date of [before, after]) {
    await expect(page.locator(`.calendar-day-header[data-date="${date}"]`)).not.toContainText(name);
    await expect(page.locator(`.editable-day[data-date="${date}"]`)).not.toHaveText("Evenement");
  }
});

When("I create an event without an end date through the API", async ({ page }) => {
  const path = `/api/teams/${new URL(page.url()).searchParams.get("team")}/events`;
  const response = await page.request.post(path, { data: { name: "Eendaags", date: "2026-06-10" } });
  expect(response.status()).toBe(201);
  const event = await response.json();
  expect(event.endDate).toBe("2026-06-10");
  await page.reload();
  await openEvents(page);
  await selectYear(page, "2026");
});

Then("that event defaults to a single day", async ({ page }) => {
  const item = page.locator("#events-list li").filter({ hasText: "Eendaags" });
  await expect(item.locator("time")).toHaveCount(1);
  await expect(item.locator("time")).toHaveAttribute("datetime", "2026-06-10");
  await page.getByRole("link", { name: "Teamkalender", exact: true }).click();
  await page.getByLabel("Kalendermaand").first().fill("2026-06");
  await expect(page.locator('.editable-day[data-date="2026-06-10"]')).toHaveText("Evenement");
  await expect(page.locator('.editable-day[data-date="2026-06-11"]')).toBeEmpty();
});
