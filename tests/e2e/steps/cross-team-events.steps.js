import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const { Given, When, Then, After } = createBdd();
let source, target, targetMember, viewer, viewerContext, event, indicators;
const password = "A-test-password-2026!";

async function register(request, name) {
  const credentials = { username: `u-${randomUUID()}`, email: `${randomUUID()}@example.test`, name, password };
  expect((await request.post("/api/register", { data: credentials })).status()).toBe(201);
  return credentials;
}

async function createTeam(request, name) {
  const response = await request.post("/api/teams", { data: { name } });
  expect(response.status()).toBe(201);
  return response.json();
}

async function setDay(request, team, memberId, date, status, period = "full") {
  const response = await request.patch(`/api/teams/${team.id}/members/${memberId}/days/${date}`, {
    data: { status, period },
  });
  expect(response.status()).toBe(200);
}

function cell(page, name, date) {
  return page.locator(`tr[data-member-name="${name}"] td[data-date="${date}"]`);
}

async function openTargetCalendar(page, month) {
  await page.goto(`/?team=${target.id}`);
  await page.locator(".calendar-month-input").first().fill(month);
  await expect(page.locator("#calendar")).not.toHaveAttribute("aria-busy", "true");
}

Given("Sam belongs to two teams and Taylor belongs only to the second team", async ({ page, browser, baseURL }) => {
  await register(page.request, "Sam");
  source = await createTeam(page.request, "Vertrouwelijk bronteam");
  target = await createTeam(page.request, "Doelteam");
  targetMember = target.members[0];
  viewerContext = await browser.newContext({ baseURL, locale: "nl-NL" });
  viewer = await viewerContext.newPage();
  const taylor = await register(viewer.request, "Taylor");
  expect((await page.request.post(`/api/teams/${target.id}/invitations`, { data: { email: taylor.email } })).status()).toBe(201);
  const mailURL = `http://127.0.0.1:${Number(new URL(baseURL).port) + 2}/messages`;
  const messages = await (await page.request.get(mailURL)).json();
  const message = messages.filter((item) => item.to.includes(taylor.email)).at(-1);
  const link = message.text.match(/http:\/\/[^\s]+/)[0];
  const token = new URL(link).searchParams.get("invite");
  expect((await viewer.request.post("/api/invitations/accept", { data: { token } })).status()).toBe(200);
});

Given("the first team has a private event from {string} through {string}", async ({ page }, date, endDate) => {
  const response = await page.request.post(`/api/teams/${source.id}/events`, {
    data: { name: "Geheim evenement", date, endDate },
  });
  expect(response.status()).toBe(201);
  event = await response.json();
});

Given("Sam has different availability in the two teams", async ({ page }) => {
  expect((await page.request.patch(`/api/teams/${source.id}/calendar-settings`, {
    data: { mode: "individual" },
  })).status()).toBe(200);
  const sourceMember = source.members[0];
  const schedule = { workingDays: [1, 2, 4, 5], biweeklyWorkingDays: [1, 2, 4, 5], isBiweekly: false };
  expect((await page.request.patch(`/api/teams/${source.id}/members/${sourceMember.id}/schedule`, { data: schedule })).status()).toBe(200);
  await setDay(page.request, source, sourceMember.id, "2026-06-09", "vacation");
  await setDay(page.request, target, targetMember.id, "2026-06-10", "part-time");
  await setDay(page.request, source, sourceMember.id, "2026-06-11", "leave", "morning");
  await setDay(page.request, target, targetMember.id, "2026-06-12", "leave", "afternoon");
  await setDay(page.request, source, sourceMember.id, "2026-06-15", "leave", "morning");
  await setDay(page.request, target, targetMember.id, "2026-06-15", "leave", "afternoon");
  expect((await page.request.post(`/api/teams/${target.id}/holidays`, {
    data: { memberId: targetMember.id, startDate: "2026-06-16", endDate: "2026-06-16" },
  })).status()).toBe(201);
  await setDay(page.request, source, sourceMember.id, "2026-06-24", "working");
});
Given("Sam has an alternating work schedule in the first team", async ({ page }) => {
  expect((await page.request.patch(`/api/teams/${source.id}/calendar-settings`, {
    data: { mode: "individual" },
  })).status()).toBe(200);
  const schedule = { workingDays: [1], biweeklyWorkingDays: [2], isBiweekly: true, scheduleAnchorDate: "2026-06-08" };
  expect((await page.request.patch(`/api/teams/${source.id}/members/${source.members[0].id}/schedule`, { data: schedule })).status()).toBe(200);
});
Given("two source teams have events with complementary half-day absences", async ({ page }) => {
  const third = await createTeam(page.request, "Nog een geheim team");
  for (const team of [source, third]) {
    expect((await page.request.patch(`/api/teams/${team.id}/calendar-settings`, { data: { mode: "individual" } })).status()).toBe(200);
    expect((await page.request.post(`/api/teams/${team.id}/events`, {
      data: { name: "Verborgen", date: "2026-06-08" },
    })).status()).toBe(201);
  }
  await setDay(page.request, source, source.members[0].id, "2026-06-08", "leave", "morning");
  await setDay(page.request, third, third.members[0].id, "2026-06-08", "leave", "afternoon");
});
Given("Taylor uses the English interface for the second team", async () => {
  expect((await viewer.request.patch(`/api/teams/${target.id}/profile`, {
    data: { name: "Taylor", language: "en" },
  })).status()).toBe(200);
});
Given("Sam marks {string} as a working day in both teams", async ({ page }, date) => {
  await setDay(page.request, target, targetMember.id, date, "working");
});

When("Taylor opens the second team's calendar for {string}", async ({}, month) => openTargetCalendar(viewer, month));
When("Sam deletes the first team's event and Taylor reloads the calendar", async ({ page }) => {
  await expect(cell(viewer, "Sam", "2026-06-08")).toHaveText("Evenement");
  expect((await page.request.delete(`/api/teams/${source.id}/events/${event.id}`, { data: {} })).status()).toBe(200);
  await openTargetCalendar(viewer, "2026-06");
});
When("Taylor requests the second team's anonymous event indicators", async () => {
  indicators = await viewer.request.get(`/api/teams/${target.id}/external-events?start=2026-06-08&end=2026-06-14`);
});
When("the anonymous event request fails while Taylor opens the calendar", async () => {
  await viewer.route("**/api/teams/*/external-events?**", (route) => route.abort("connectionrefused"));
  await openTargetCalendar(viewer, "2026-06");
});

Then("Sam has an anonymous event on {string}", async ({}, date) => {
  await expect(cell(viewer, "Sam", date)).toHaveText("Evenement");
  await expect(cell(viewer, "Sam", date)).toHaveAttribute("data-external-event", "full");
});
Then("Taylor has no event on {string}", async ({}, date) => {
  await expect(cell(viewer, "Taylor", date)).not.toHaveText("Evenement");
  await expect(cell(viewer, "Taylor", date)).not.toHaveAttribute("data-external-event");
});
Then("Sam has no event on {string}", async ({}, date) => {
  await expect(cell(viewer, "Sam", date)).not.toHaveAttribute("data-external-event");
});
Then("Sam's day {string} shows {string}", async ({}, date, status) => {
  await expect(cell(viewer, "Sam", date)).toHaveText(status);
});
Then("Sam has an anonymous event in the afternoon on {string}", async ({}, date) => {
  const day = cell(viewer, "Sam", date);
  await expect(day).toHaveAttribute("data-external-event", "afternoon");
  await expect(day).toContainText("Evenement");
  await expect(day).toHaveCSS("background-image", /linear-gradient/);
  await expect(day.locator("button")).toHaveAttribute("aria-label", /Evenement.*Middag/i);
});
Then("Sam has leave in the afternoon and an event in the morning on {string}", async ({}, date) => {
  const day = cell(viewer, "Sam", date);
  await expect(day).toHaveAttribute("data-external-event", "morning");
  await expect(day).toContainText("Verlof");
  await expect(day).toContainText("Evenement");
  await expect(day).toHaveCSS("background-image", /linear-gradient/);
  await expect(day.locator("button")).toHaveAttribute("aria-label", /Verlof.*Middag.*Evenement.*Ochtend/i);
});
Then("the original event and team details are not disclosed", async ({ page }) => {
  const response = await viewer.request.get(`/api/teams/${target.id}/external-events?start=2026-06-08&end=2026-06-14`);
  const body = await response.text();
  expect(body).not.toContain("Geheim evenement");
  expect(body).not.toContain("Vertrouwelijk bronteam");
  expect(body).not.toContain(source.id);
  expect(body).not.toContain(event.id);
  await expect(viewer.locator('.calendar-day-header[data-date="2026-06-08"]')).not.toContainText("Geheim evenement");
  expect((await viewer.request.get(`/api/teams/${source.id}`)).status()).toBe(403);
  expect((await page.request.get(`/api/teams/${target.id}`)).status()).toBe(200);
});
Then("the endpoint returns only anonymous dates and periods for the shared member", async () => {
  expect(indicators.status()).toBe(200);
  expect(await indicators.json()).toEqual({ days: [
    { memberId: targetMember.id, date: "2026-06-08", period: "full" },
    { memberId: targetMember.id, date: "2026-06-09", period: "full" },
    { memberId: targetMember.id, date: "2026-06-10", period: "full" },
    { memberId: targetMember.id, date: "2026-06-11", period: "full" },
    { memberId: targetMember.id, date: "2026-06-12", period: "full" },
  ] });
});
Then("unauthenticated users and nonmembers cannot access the indicators", async ({ request, baseURL }) => {
  const path = `/api/teams/${source.id}/external-events?start=2026-06-08&end=2026-06-14`;
  expect((await viewer.request.get(path)).status()).toBe(403);
  expect((await request.get(new URL(path, baseURL).href)).status()).toBe(401);
});
Then("invalid or excessive date ranges are rejected", async () => {
  for (const query of ["", "?start=bad&end=2026-06-14", "?start=2026-06-15&end=2026-06-14",
    "?start=2026-01-01&end=2028-01-01"]) {
    const response = await viewer.request.get(`/api/teams/${target.id}/external-events${query}`);
    expect(response.status()).toBe(400);
  }
  const maximum = await viewer.request.get(`/api/teams/${target.id}/external-events?start=2026-01-01&end=2027-02-04`);
  expect(maximum.status()).toBe(200);
  const tooLong = await viewer.request.get(`/api/teams/${target.id}/external-events?start=2026-01-01&end=2027-02-05`);
  expect(tooLong.status()).toBe(400);
});
Then("the calendar reports the loading error", async () => {
  await expect(viewer.getByRole("alert")).toContainText("Geen verbinding met de server.");
});
After(async () => {
  if (viewerContext) await viewerContext.close();
  viewerContext = undefined;
  viewer = undefined;
});
