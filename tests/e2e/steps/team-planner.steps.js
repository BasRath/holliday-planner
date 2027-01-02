import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { addEvent, removeEvent } from "./events.steps.js";

const { Given, When, Then, After } = createBdd();
let account;

async function registerAccount(page, name = "Sam", invite = null) {
  account = { username: `u-${randomUUID()}`, password: "A-test-password-2026!", email: `${randomUUID()}@example.test`, name };
  await page.goto(invite ?? "/");
  if (!invite) await page.getByRole("button", { name: "Account aanmaken", exact: true }).click();
  await page.getByLabel("Gebruikersnaam", { exact: true }).fill(account.username);
  await page.getByLabel("Wachtwoord", { exact: true }).fill(account.password);
  if (!invite) await page.getByLabel("E-mailadres", { exact: true }).fill(account.email);
  await page.getByLabel("Naam", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Registreren", exact: true }).click();
  await expect(page.getByRole("button", { name: "Uitloggen" })).toBeVisible();
}

async function createTeam(page, name, memberName = "Sam") {
  await registerAccount(page, memberName);
  await page.goto("/");
  await page.getByLabel("Teamnaam").fill(name);
  await page.getByRole("button", { name: "Team aanmaken" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

async function addMember(page, name) {
  await page.getByRole("link", { name: "Mijn profiel", exact: true }).click();
  await expect(page.getByTestId(`member-${name}`)).toBeVisible();
}

async function setMemberWeekdays(page, memberName, weekName, weekdays) {
  const fieldset = page
    .getByTestId(`member-${memberName}`)
    .getByRole("group", { name: weekName });
  for (const day of ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"]) {
    const checkbox = fieldset.getByRole("checkbox", { name: day });
    await checkbox.setChecked(weekdays.includes(day));
  }
}

Given("I open the holiday planner", async ({ page }) => {
  await registerAccount(page);
});

When("I create a team named {string}", async ({ page }, name) => {
  await page.getByLabel("Teamnaam").fill(name);
  await page.getByRole("button", { name: "Team aanmaken" }).click();
});

Then("the planner shows the {string} team", async ({ page }, name) => {
  await expect(page.getByRole("heading", { name })).toBeVisible();
});

Then("the address bar identifies the current team", async ({ page }) => {
  const me = await (await page.request.get("/api/me")).json();
  const team = me.teams.find((item) => item.name === "Product");
  expect(team).toBeDefined();
  expect(new URL(page.url()).searchParams.get("team")).toBe(team.id);
});

let sharedContext;
let sharedPage;

When("I open the current team address in another browser", async ({ browser, page }) => {
  sharedContext = await browser.newContext({ locale: "nl-NL" });
  sharedPage = await sharedContext.newPage();
  await sharedPage.goto(page.url());
  await sharedPage.getByLabel("Gebruikersnaam", { exact: true }).fill(account.username);
  await sharedPage.getByLabel("Wachtwoord", { exact: true }).fill(account.password);
  await sharedPage.getByRole("button", { name: "Inloggen", exact: true }).click();
});

When("I open the {string} page from the team calendar", async ({ page }, name) => {
  const links = { profile: "Mijn profiel", events: "Evenementen" };
  if (name !== "calendar") await page.getByRole("link", { name: links[name], exact: true }).click();
});

Then("the header has no copy-link controls", async ({ page }) => {
  await expect(page.locator("#share-wrap")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Kopieer link", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Deelbare teamlink", { exact: true })).toHaveCount(0);
});

Then(
  "the other browser shows the {string} team and {string}",
  async ({}, teamName, memberName) => {
    await expect(sharedPage.getByRole("heading", { name: teamName })).toBeVisible();
    await expect(sharedPage.locator(`tr[data-member-name="${memberName}"]`).first()).toBeVisible();
  },
);

After(async () => {
  if (sharedContext) {
    await sharedContext.close();
    sharedContext = undefined;
    sharedPage = undefined;
  }
});

Given(
  'the "Product" team has a member named {string}',
  async ({ page }, name) => {
    await createTeam(page, "Product", name);
  },
);

When(
  "I record Alex as on holiday from {string} through {string}",
  async ({ page }, startDate, endDate) => {
    await page.getByText("Mijn vakantie vastleggen", { exact: true }).click();
    await page.getByLabel("Begindatum vakantie").fill(startDate);
    await page.getByLabel("Einddatum vakantie").fill(endDate);
    await page.getByRole("button", { name: "Vakantie vastleggen" }).click();
    await expect(page.locator(`.editable-day[data-date="${startDate}"]`)).toHaveText("Vakantie");
  },
);

Then(
  "Alex's holiday appears on each matching date in the shared planner",
  async ({ page }) => {
    for (let day = 8; day <= 12; day += 1) {
      const date = `2026-06-${String(day).padStart(2, "0")}`;
      await expect(
        page.locator(`tr[data-member-name="Alex"] [data-date="${date}"]`),
      ).toHaveText("Vakantie");
    }
  },
);

When("I set Sam's working days to Monday, Wednesday, and Friday", async ({ page }) => {
  await addMember(page, "Sam");
  for (const [day, checked] of [
    ["Maandag", true],
    ["Dinsdag", false],
    ["Woensdag", true],
    ["Donderdag", false],
    ["Vrijdag", true],
  ]) {
    const checkbox = page.getByRole("checkbox", { name: day });
    if ((await checkbox.isChecked()) !== checked) {
      await checkbox.setChecked(checked);
    }
  }
  await page.getByRole("button", { name: "Werkschema opslaan voor Sam" }).click();
  await expect(page.getByRole("status")).toHaveText("Werkschema opgeslagen.");
});

Then(
  "Sam's schedule shows Monday, Wednesday, and Friday as working days",
  async ({ page }) => {
    await expect(page.getByTestId("member-schedule-Sam")).toContainText(
      "Maandag, Woensdag, Vrijdag",
    );
  },
);

Then("Sam's schedule shows Tuesday and Thursday as non-working days", async ({ page }) => {
  const schedule = page.getByTestId("member-schedule-Sam");
  await expect(schedule).toContainText("Dinsdag en Donderdag vrij");
});

Given('the "Product" team has been created', async ({ page }) => {
  await createTeam(page, "Product");
});

When("I open the planner for April 2026", async ({ page }) => {
  if (new URL(page.url()).pathname === "/profile") await page.getByRole("link", { name: "Teamkalender", exact: true }).click();
  await page.getByLabel("Kalendermaand").first().fill("2026-04");
});

When("I open the planner for June 2026", async ({ page }) => {
  if (new URL(page.url()).pathname === "/profile") await page.getByRole("link", { name: "Teamkalender", exact: true }).click();
  await page.getByLabel("Kalendermaand").first().fill("2026-06");
});

Then("the calendar has a row for Sam", async ({ page }) => {
  const memberRows = page.locator('tr[data-member-name="Sam"]');
  await expect(memberRows).toHaveCount(await page.locator(".week-table").count());
  await expect(memberRows.first()).toBeVisible();
});

Then("Sam's row marks June 9 as a non-working day", async ({ page }) => {
  await expect(
    page.locator('tr[data-member-name="Sam"] [data-date="2026-06-09"]'),
  ).toHaveText("Parttime");
});

Then("Sam's June 14 weekend cell is shaded and empty", async ({ page }) => {
  const weekendCell = page.locator('tr[data-member-name="Sam"] [data-date="2026-06-14"]');
  await expect(weekendCell).toHaveClass(/weekend/);
  await expect(weekendCell).toBeEmpty();
});

When("I reload the planner", async ({ page }) => {
  await page.reload();
  await expect(page.getByRole("heading", { name: "Teamkalender", exact: true })).toBeVisible();
});

When("I reload the signed-out planner", async ({ page }) => {
  await page.reload();
  await expect(page.getByRole("heading", { name: "Inloggen", exact: true })).toBeVisible();
});

When("I open the calendar month {string}", async ({ page }, month) => {
  await page.getByLabel("Kalendermaand").first().fill(month);
});

Given("the planner date is {string}", async ({ page }, date) => {
  await page.clock.setFixedTime(new Date(date));
});

When("I click calendar navigation {string}", async ({ page }, name) => {
  await page.getByRole("button", { name, exact: true }).first().click();
});

When("I activate calendar navigation {string} with the keyboard", async ({ page }, name) => {
  const button = page.getByRole("button", { name, exact: true }).first();
  await button.focus();
  await page.keyboard.press("Enter");
});

Then("the calendar month is {string} with dates from {string} through {string}",
  async ({ page }, month, first, last) => {
    await expect(page.getByLabel("Kalendermaand").first()).toHaveValue(month);
    const dates = [];
    for (const date = new Date(`${first}T00:00:00Z`); date <= new Date(`${last}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + 1)) {
      dates.push(date.toISOString().slice(0, 10));
    }
    await expect(page.locator(".calendar-day-header")).toHaveCount(dates.length);
    expect(await page.locator(".calendar-day-header").evaluateAll(
      (headings) => headings.map((heading) => heading.dataset.date),
    )).toEqual(dates);
    await expect(page.locator('.member-day[data-date="' + month + '-15"]')).toBeVisible();
  },
);

Then("the calendar shows six weeks", async ({ page }) => {
  await expect(page.locator(".calendar-week")).toHaveCount(6);
});

Then("the planner asks me to select a valid calendar month", async ({ page }) => {
  await expect(page.getByRole("alert")).toHaveText("Kies eerst een geldige kalendermaand.");
});

Then("the calendar navigation error is cleared", async ({ page }) => {
  await expect(page.locator("#error-message")).toBeHidden();
});

When("I use a calendar viewport of {int} pixels", async ({ page }, width) => {
  await page.setViewportSize({ width, height: 900 });
});

Then("calendar navigation is displayed above and below the weeks", async ({ page }) => {
  const above = page.getByRole("group", { name: "Kalendernavigatie boven", exact: true });
  const below = page.getByRole("group", { name: "Kalendernavigatie onder", exact: true });
  for (const group of [above, below]) {
    await expect(group.getByLabel("Kalendermaand")).toBeVisible();
    await expect(group.getByRole("button", { name: "Vorige maand", exact: true })).toHaveCount(0);
    for (const name of ["Volgende maand", "Huidige weken"]) {
      await expect(group.getByRole("button", { name, exact: true })).toBeVisible();
    }
  }
  const top = await above.boundingBox();
  const bottom = await below.boundingBox();
  const calendar = await page.locator("#calendar").boundingBox();
  expect(top.y + top.height).toBeLessThanOrEqual(calendar.y);
  expect(bottom.y).toBeGreaterThanOrEqual(calendar.y + calendar.height);
  expect(bottom.x).toBeGreaterThanOrEqual(0);
  expect(bottom.x + bottom.width).toBeLessThanOrEqual(page.viewportSize().width);
});

When("I select the bottom calendar month {string}", async ({ page }, month) => {
  await page.getByRole("group", { name: "Kalendernavigatie onder", exact: true }).getByLabel("Kalendermaand").fill(month);
});

When("I click bottom calendar navigation {string}", async ({ page }, name) => {
  await page.getByRole("group", { name: "Kalendernavigatie onder", exact: true })
    .getByRole("button", { name, exact: true }).click();
});

When("I activate bottom calendar navigation {string} with the keyboard", async ({ page }, name) => {
  const button = page.getByRole("group", { name: "Kalendernavigatie onder", exact: true })
    .getByRole("button", { name, exact: true });
  await button.focus();
  await button.press("Enter");
});

Then("both calendar month selectors show {string}", async ({ page }, month) => {
  const inputs = page.getByLabel("Kalendermaand");
  await expect(inputs).toHaveCount(2);
  await expect(inputs.first()).toHaveValue(month);
  await expect(inputs.last()).toHaveValue(month);
});

Then("{string} is marked as a public holiday for both members", async ({ page }, date) => {
  for (const name of ["Sam", "Taylor"]) {
    const cell = page.locator(`tr[data-member-name="${name}"] [data-date="${date}"]`);
    await expect(cell).toHaveText("Feestdag");
    await expect(cell).toHaveClass(/public-holiday/);
    await expect(cell).not.toHaveClass(/non-working-day/);
  }
});

Then("its public-holiday color differs from an ordinary weekend", async ({ page }) => {
  const holiday = page.locator(".member-day.public-holiday").first();
  const weekend = page.locator(".member-day.weekend:not(.public-holiday)").first();
  const colors = await Promise.all([holiday, weekend].map((cell) =>
    cell.evaluate((element) => getComputedStyle(element).backgroundColor),
  ));
  expect(colors[0]).not.toBe(colors[1]);
});

Then("part-time days, public holidays, and weekends have distinct colors", async ({ page }) => {
  const row = page.locator('tr[data-member-name="Sam"]');
  const partTime = row.locator('[data-date="2026-04-28"]');
  const holiday = row.locator('[data-date="2026-04-27"]');
  const weekend = row.locator('[data-date="2026-04-25"]');
  await expect(partTime).toHaveText("Parttime");
  await expect(holiday).toHaveText("Feestdag");
  await expect(weekend).toBeEmpty();
  const colors = await Promise.all([partTime, holiday, weekend].map((cell) =>
    cell.evaluate((element) => getComputedStyle(element).backgroundColor),
  ));
  expect(new Set(colors).size).toBe(3);
});

Then("Sam's May 5 public holiday takes precedence over the part-time day off", async ({ page }) => {
  const cell = page.locator('tr[data-member-name="Sam"] [data-date="2026-05-05"]');
  await expect(cell).toHaveText("Feestdag");
  await expect(cell).toHaveClass(/public-holiday/);
  await expect(cell).not.toHaveClass(/non-working-day/);
});

Then("Alex's April 27 cell still shows the recorded holiday", async ({ page }) => {
  const cell = page.locator('tr[data-member-name="Alex"] [data-date="2026-04-27"]');
  await expect(cell).toHaveText("Vakantie");
  await expect(cell).toHaveClass(/team-holiday/);
  await expect(cell).not.toHaveClass(/public-holiday/);
});

When("I edit my calendar day {string} to {string}", async ({ page }, date, status) => {
  await page.locator(`.editable-day[data-date="${date}"]`).click();
  const editor = page.getByRole("dialog", { name: "Dag wijzigen" });
  await expect(editor).toBeVisible();
  await editor.getByLabel("Dagindeling").selectOption({ label: status });
  await editor.getByRole("button", { name: "Dag opslaan" }).click();
  await expect(editor).not.toBeVisible();
});

Then("my day {string} shows {string}", async ({ page }, date, label) => {
  await expect(page.locator(`.editable-day[data-date="${date}"]`)).toHaveText(label);
});

When("I reopen my calendar day {string}", async ({ page }, date) => {
  await page.locator(`.editable-day[data-date="${date}"]`).click();
});

When("I edit my calendar day {string} to {string} for {string}", async ({ page }, date, status, period) => {
  await page.locator(`.editable-day[data-date="${date}"]`).click();
  const editor = page.getByRole("dialog", { name: "Dag wijzigen" });
  await editor.getByLabel("Dagindeling").selectOption({ label: status });
  await editor.getByLabel("Dagdeel", { exact: true }).selectOption({ label: period });
  await editor.getByRole("button", { name: "Dag opslaan" }).click();
  await expect(editor).toBeHidden();
});

async function expectHalfDayColor(cell, side, date, status) {
  const colors = { Vakantie: "rgb(230, 243, 233)", Verlof: "rgb(224, 235, 255)", Studie: "rgb(223, 244, 242)" };
  const direction = side === "left" ? "right" : "left";
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const baseColor = weekday === 0 || weekday === 6 ? "rgb(237, 240, 243)" : "rgb(255, 255, 255)";
  await expect(cell).toHaveCSS("background-image",
    `linear-gradient(to ${direction}, ${colors[status]} 50%, ${baseColor} 50%)`);
  const button = cell.locator(".day-button");
  await expect(button).toHaveCSS("text-align", "left");
  await expect(button).toHaveCSS("padding-left", "5px");
  await expect(button).toHaveAccessibleName(new RegExp(`${status}.*${side === "left" ? "Ochtend" : "Middag"}`));
}

Then("only the {string} half of my day {string} has the {string} color", async ({ page }, side, date, status) => {
  await expectHalfDayColor(page.locator(`.editable-day[data-date="${date}"]`), side, date, status);
});

When("the teammate confirms and changes Sam's day to {string} for {string}", async ({}, status, period) => {
  const editor = invitedPage.getByRole("dialog", { name: "Dag wijzigen" });
  await editor.getByRole("checkbox").check();
  await editor.getByLabel("Dagindeling").selectOption({ label: status });
  await editor.getByLabel("Dagdeel", { exact: true }).selectOption({ label: period });
  await editor.getByRole("button", { name: "Dag opslaan" }).click();
  await expect(editor).toBeHidden();
});

Then("the right half of Sam's day shows the confirmed study absence", async ({ page }) => {
  const date = "2026-06-08";
  const cell = invitedPage.locator(`tr[data-member-name="Sam"] [data-date="${date}"]`);
  await expect(cell).toHaveText("Studie");
  await expectHalfDayColor(cell, "right", date, "Studie");
  await page.reload();
  await page.getByLabel("Kalendermaand").first().fill("2026-06");
  await expectHalfDayColor(page.locator(`.editable-day[data-date="${date}"]`), "right", date, "Studie");
});

Then("the day editor retains {string} for {string}", async ({ page }, status, period) => {
  const editor = page.getByRole("dialog", { name: "Dag wijzigen" });
  await expect(editor.getByLabel("Dagindeling").locator("option:checked")).toHaveText(status);
  await expect(editor.getByLabel("Dagdeel", { exact: true }).locator("option:checked")).toHaveText(period);
});

Then("my day {string} has a full-day absence color", async ({ page }, date) => {
  const cell = page.locator(`.editable-day[data-date="${date}"]`);
  await expect(cell).toHaveCSS("background-image", "none");
  await expect(cell).toHaveCSS("background-color", "rgb(224, 235, 255)");
});

Then("my day {string} has no half-day marking", async ({ page }, date) => {
  await expect(page.locator(`.editable-day[data-date="${date}"]`)).toHaveCSS("background-image", "none");
});

Then("half-day options are available only for vacation, leave and study", async ({ page }) => {
  const editor = page.getByRole("dialog", { name: "Dag wijzigen" });
  for (const status of ["Vakantie", "Verlof", "Studie"]) {
    await editor.getByLabel("Dagindeling").selectOption({ label: status });
    await expect(editor.getByLabel("Dagdeel", { exact: true })).toBeVisible();
  }
  await editor.getByLabel("Dagdeel", { exact: true }).selectOption({ label: "Ochtend" });
  for (const status of ["Werkdag", "Parttime", "Volgens werkschema en vakanties"]) {
    await editor.getByLabel("Dagindeling").selectOption({ label: status });
    await expect(editor.getByLabel("Dagdeel", { exact: true })).toBeHidden();
  }
  await editor.getByLabel("Dagindeling").selectOption({ label: "Vakantie" });
  await expect(editor.getByLabel("Dagdeel", { exact: true })).toHaveValue("full");
  await editor.getByRole("button", { name: "Annuleren" }).click();
});

Then("invalid half-day requests are rejected without changing the day", async ({ page }) => {
  const path = `/api/teams/${new URL(page.url()).searchParams.get("team")}`;
  const before = await (await page.request.get(path)).json();
  const member = before.members.find((item) => item.name === "Sam");
  for (const data of [
    { status: "leave", period: "night" },
    { status: "study", period: null },
    { status: "working", period: "morning" },
    { status: "part-time", period: "afternoon" },
    { status: "schedule", period: "morning" },
  ]) {
    const response = await page.request.patch(`${path}/members/${member.id}/days/2026-06-08`, { data });
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toMatch(/dagdeel/);
  }
  expect(await (await page.request.get(path)).json()).toEqual(before);
});

Then("the next Tuesday remains a part-time day off", async ({ page }) => {
  await expect(page.locator('.editable-day[data-date="2026-06-16"]')).toHaveText("Parttime");
});

Then("my recurring work schedule is unchanged", async ({ page }) => {
  const teamId = new URL(page.url()).searchParams.get("team");
  const team = await (await page.request.get(`/api/teams/${teamId}`)).json();
  const sam = team.members.find((member) => member.name === "Sam");
  expect(sam.workingDays).toEqual([1, 3, 5]);
  expect(sam.isBiweekly).toBe(false);
  expect(sam.dayOverrides["2026-06-09"]).toBe("working");
});

When("I open my day editor using the keyboard", async ({ page }) => {
  const button = page.locator('.editable-day[data-date="2026-06-08"] .day-button');
  await button.focus();
  await button.press("Enter");
});

Then("the Dutch day editor is displayed", async ({ page }) => {
  const editor = page.getByRole("dialog", { name: "Dag wijzigen" });
  await expect(editor).toBeVisible();
  await expect(editor).toContainText("maandag 8 juni 2026");
  await expect(editor).toContainText("Je vaste werkschema blijft ongewijzigd.");
  await expect(editor.getByLabel("Dagindeling")).toHaveValue("schedule");
});

When("I dismiss the editor with Escape", async ({ page }) => {
  await page.keyboard.press("Escape");
});

Then("the original day is unchanged", async ({ page }) => {
  await expect(page.getByRole("dialog", { name: "Dag wijzigen" })).not.toBeVisible();
  await expect(page.locator('.editable-day[data-date="2026-06-08"]')).toBeEmpty();
  await expect(page.locator('.editable-day[data-date="2026-06-08"] .day-button')).toBeFocused();
});

When("the connection fails while saving a calendar day", async ({ page }) => {
  await page.route("**/api/teams/*/members/*/days/*", (route) => route.abort("connectionrefused"));
  await page.locator('.editable-day[data-date="2026-06-08"]').click();
  const editor = page.getByRole("dialog", { name: "Dag wijzigen" });
  await editor.getByLabel("Dagindeling").selectOption({ label: "Verlof" });
  await editor.getByRole("button", { name: "Dag opslaan" }).click();
});

Then("the day editor shows a Dutch error and keeps the unsaved selection", async ({ page }) => {
  const editor = page.getByRole("dialog", { name: "Dag wijzigen" });
  await expect(editor).toBeVisible();
  await expect(editor.getByRole("alert")).toHaveText(
    "Geen verbinding met de server. Controleer je verbinding en probeer het opnieuw.",
  );
  await expect(editor.getByLabel("Dagindeling")).toHaveValue("leave");
  await expect(editor.getByRole("button", { name: "Dag opslaan" })).toBeEnabled();
});

When("I enable Sam's two-week schedule", async ({ page }) => {
  await addMember(page, "Sam");
  await page
    .getByTestId("member-Sam")
    .getByRole("checkbox", { name: "Tweewekelijkse planning" })
    .check();
});

When("I set Sam's Week 1 workdays to Monday and Wednesday", async ({ page }) => {
  await setMemberWeekdays(page, "Sam", "Week 1", ["Maandag", "Woensdag"]);
});

When("I set Sam's Week 2 workdays to Tuesday and Thursday", async ({ page }) => {
  await setMemberWeekdays(page, "Sam", "Week 2", ["Dinsdag", "Donderdag"]);
});

When("I save Sam's schedule", async ({ page }) => {
  await page.getByRole("button", { name: "Werkschema opslaan voor Sam" }).click();
});

Then("Sam's schedule shows two distinct week patterns", async ({ page }) => {
  const summary = page.getByTestId("member-schedule-Sam");
  await expect(summary).toContainText("Week 1: Maandag, Woensdag");
  await expect(summary).toContainText("Week 2: Dinsdag, Donderdag");
  await expect(page.getByTestId("member-Sam")).toContainText("Week 1 begint op maandag");
});

Then(
  "the calendar follows the two-week pattern anchored to this Monday",
  async ({ page }) => {
    const dates = await getCurrentCycleDates(page);
    await page.getByRole("link", { name: "Teamkalender", exact: true }).click();
    await page.getByLabel("Kalendermaand").first().fill(dates.nextMonday.slice(0, 7));
    const row = page.locator('tr[data-member-name="Sam"]');
    await expect(row.locator(`[data-date="${dates.monday}"]`)).toBeEmpty();
    await expect(row.locator(`[data-date="${dates.nextMonday}"]`)).toHaveText("Parttime");
  },
);

Then("the Week 2 day off remains visible after reloading the planner", async ({ page }) => {
  const dates = await getCurrentCycleDates(page);
  await page.reload();
  await page.getByLabel("Kalendermaand").first().fill(dates.nextMonday.slice(0, 7));
  await expect(
    page.locator(`tr[data-member-name="Sam"] [data-date="${dates.nextMonday}"]`),
  ).toHaveText("Parttime");
});

async function getCurrentCycleDates(page) {
  return page.evaluate(() => {
    const monday = new Date();
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const nextMonday = new Date(monday);
    nextMonday.setDate(nextMonday.getDate() + 7);
    const format = (date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate(),
      ).padStart(2, "0")}`;
    return { monday: format(monday), nextMonday: format(nextMonday) };
  });
}

Given("I register a new planner account", async ({ page }) => {
  await registerAccount(page);
});

When("I sign out", async ({ page }) => {
  await page.getByRole("button", { name: "Uitloggen" }).click();
});

Then("the planner requires login", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Inloggen", exact: true })).toBeVisible();
});

When("I sign in with my account", async ({ page }) => {
  await page.getByLabel("Gebruikersnaam", { exact: true }).fill(account.username);
  await page.getByLabel("Wachtwoord", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Inloggen", exact: true }).click();
});

When("I open My profile", async ({ page }) => {
  await page.getByRole("link", { name: "Mijn profiel", exact: true }).click();
});

When("I change my display name to {string}", async ({ page }, name) => {
  await page.getByLabel("Weergavenaam").fill(name);
});

When("I save my profile", async ({ page }) => {
  await page.getByRole("button", { name: "Profiel opslaan", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Profiel opgeslagen.");
  await page.getByRole("link", { name: "Teamkalender", exact: true }).click();
});

Then("my calendar row is named {string}", async ({ page }, name) => {
  await expect(page.locator(`tr[data-member-name="${name}"]`).first()).toBeVisible();
});

Then("schedule setup is not shown on the calendar page", async ({ page }) => {
  await expect(page.getByRole("checkbox", { name: "Tweewekelijkse planning" })).toHaveCount(0);
});

let inviteEmail;
let invitationLink;
let teamBeforeInvite;
let invitedContext;
let invitedPage;

async function inviteTeammate(page) {
  inviteEmail = `${randomUUID()}@example.test`;
  teamBeforeInvite = await (await page.request.get(`/api/teams/${new URL(page.url()).searchParams.get("team")}`)).json();
  await page.getByText("Teamlid uitnodigen", { exact: true }).click();
  await page.getByLabel("E-mailadres teamlid").fill(inviteEmail);
  await page.getByRole("button", { name: "Uitnodiging versturen" }).click();
  await expect(page.getByRole("status")).toHaveText("Uitnodiging per e-mail verstuurd.");
}

async function readInvitationEmail(request, baseURL) {
  const messages = await (await request.get(`http://127.0.0.1:${Number(new URL(baseURL).port) + 2}/messages`)).json();
  const email = messages.find((message) => message.to.includes(inviteEmail));
  if (!email) throw new Error("De testuitnodiging ontbreekt in de e-mailstub.");
  return email;
}

async function prepareInvitation(page, request, baseURL) {
  await inviteTeammate(page);
  const email = await readInvitationEmail(request, baseURL);
  invitationLink = email.text.match(/http:\/\/[^\s]+/)[0];
}

async function acceptInvitation(browser) {
  invitedContext = await browser.newContext({ locale: "nl-NL" });
  invitedPage = await invitedContext.newPage();
  await registerAccount(invitedPage, "Taylor", invitationLink);
}

When("I invite a teammate by email", async ({ page }) => inviteTeammate(page));

Then("the invitation email is sent from the configured sender", async ({ request, baseURL }) => {
  const email = await readInvitationEmail(request, baseURL);
  expect(email.from).toBe("vakantieplanner@rath-daad.nl");
  invitationLink = email.text.match(/http:\/\/[^\s]+/)[0];
});

Given("a teammate has a pending email invitation", async ({ page, request, baseURL }) => {
  await prepareInvitation(page, request, baseURL);
});

Given("a teammate has accepted an email invitation", async ({ page, request, baseURL, browser }) => {
  await prepareInvitation(page, request, baseURL);
  await acceptInvitation(browser);
});

When("the teammate accepts the emailed invitation", async ({ browser }) => acceptInvitation(browser));

When("I save two different calendar dates concurrently", async ({ page }) => {
  const path = `/api/teams/${new URL(page.url()).searchParams.get("team")}`;
  const team = await (await page.request.get(path)).json();
  const member = team.members.find((item) => item.name === "Sam");
  const responses = await Promise.all([
    page.request.patch(`${path}/members/${member.id}/days/2026-06-08`, { data: { status: "leave" } }),
    page.request.patch(`${path}/members/${member.id}/days/2026-06-09`, { data: { status: "study" } }),
  ]);
  expect(responses.map((response) => response.status())).toEqual([200, 200]);
});

let concurrentRegistrations;
When("two accounts accept the same invitation concurrently", async ({ browser, page }) => {
  const contexts = await Promise.all([browser.newContext({ locale: "nl-NL" }), browser.newContext({ locale: "nl-NL" })]);
  try {
    const candidates = [0, 1].map((index) => ({ username: `u-${randomUUID()}`, password: "A-test-password-2026!",
      name: `Taylor ${index}`, invite: new URL(invitationLink).searchParams.get("invite") }));
    const responses = await Promise.all(contexts.map((context, index) =>
      context.request.post(new URL("/api/register", page.url()).href, { data: candidates[index] })));
    concurrentRegistrations = await Promise.all(responses.map(async (response, index) => ({
      status: response.status(), body: await response.json(), candidate: candidates[index],
    })));
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

Then("exactly one account joins the team", async ({ page }) => {
  expect(concurrentRegistrations.filter((result) => result.status === 201)).toHaveLength(1);
  const failed = concurrentRegistrations.find((result) => result.status !== 201);
  expect(failed.status).toBe(410);
  const team = await (await page.request.get(`/api/teams/${teamBeforeInvite.id}`)).json();
  expect(team.members).toHaveLength(2);
  const login = await page.request.post("/api/login", { data: failed.candidate });
  expect(login.status()).toBe(401);
});

When("the teammate adds the event {string} on {string}", async ({}, name, date) => {
  await addEvent(invitedPage, name, date);
});

When("the teammate removes the event {string}", async ({}, name) => {
  await removeEvent(invitedPage, name);
});

Then("the teammate can see the {string} team", async ({}, name) => {
  await expect(invitedPage.getByRole("heading", { name, exact: true })).toBeVisible();
});

Then("the teammate cannot change Sam's schedule or holidays", async ({}) => {
  const sam = teamBeforeInvite.members.find((member) => member.name === "Sam");
  const path = `/api/teams/${teamBeforeInvite.id}`;
  const schedule = await invitedPage.request.patch(`${path}/members/${sam.id}/schedule`, {
    data: { workingDays: [], biweeklyWorkingDays: [], isBiweekly: false },
  });
  expect(schedule.status()).toBe(403);
  const holiday = await invitedPage.request.post(`${path}/holidays`, {
    data: { memberId: sam.id, startDate: "2026-06-01", endDate: "2026-06-02" },
  });
  expect(holiday.status()).toBe(403);
  const team = await (await invitedPage.request.get(path)).json();
  expect(team.members.find((member) => member.id === sam.id)).toEqual(sam);
});

Then("changing Sam's individual days requires explicit confirmation", async ({}) => {
  const sam = teamBeforeInvite.members.find((member) => member.name === "Sam");
  const response = await invitedPage.request.patch(
    `/api/teams/${teamBeforeInvite.id}/members/${sam.id}/days/2026-06-08`,
    { data: { status: "leave" } },
  );
  expect(response.status()).toBe(409);
  await invitedPage.getByLabel("Kalendermaand").first().fill("2026-06");
  await expect(
    invitedPage.locator('tr[data-member-name="Sam"] [data-date="2026-06-08"] .day-button'),
  ).toBeVisible();
  await expect(
    invitedPage.locator('tr[data-member-name="Taylor"] [data-date="2026-06-08"] .day-button'),
  ).toBeVisible();
});

When("the teammate opens Sam's day {string}", async ({}, date) => {
  await invitedPage.getByLabel("Kalendermaand").first().fill(date.slice(0, 7));
  await invitedPage.locator(`tr[data-member-name="Sam"] [data-date="${date}"]`).click();
});

Then("a warning names Sam and blocks saving without confirmation", async ({}) => {
  const editor = invitedPage.getByRole("dialog", { name: "Dag wijzigen" });
  await expect(editor).toBeVisible();
  await expect(editor.locator("#day-warning")).toContainText("je wijzigt de dagindeling van Sam");
  await expect(editor.getByRole("checkbox")).not.toBeChecked();
  await expect(editor.getByRole("button", { name: "Dag opslaan" })).toBeDisabled();
});

When("the teammate confirms and changes Sam's day to {string}", async ({}, status) => {
  const editor = invitedPage.getByRole("dialog", { name: "Dag wijzigen" });
  await editor.getByLabel("Dagindeling").selectOption({ label: status });
  await editor.getByRole("checkbox").check();
  await editor.getByRole("button", { name: "Dag opslaan" }).click();
  await expect(editor).not.toBeVisible();
});

Then("Sam's day shows the confirmed change", async ({ page }) => {
  await expect(invitedPage.locator('tr[data-member-name="Sam"] [data-date="2026-06-08"]')).toHaveText("Verlof");
  await page.reload();
  await page.getByLabel("Kalendermaand").first().fill("2026-06");
  await expect(page.locator('.editable-day[data-date="2026-06-08"]')).toHaveText("Verlof");
});

When("the teammate cancels the day editor", async ({}) => {
  await invitedPage.getByRole("dialog", { name: "Dag wijzigen" }).getByRole("button", { name: "Annuleren" }).click();
});

Then("Sam's day remains unchanged", async ({}) => {
  await expect(invitedPage.getByRole("dialog", { name: "Dag wijzigen" })).not.toBeVisible();
  await expect(invitedPage.locator('tr[data-member-name="Sam"] [data-date="2026-06-08"]')).toBeEmpty();
});

Then("the invitation cannot be used again", async ({ request }) => {
  const token = new URL(invitationLink).searchParams.get("invite");
  expect((await request.get(`/api/invitation?token=${token}`)).status()).toBe(410);
});

When("the email service fails to send an invitation", async ({ page }) => {
  await page.getByText("Teamlid uitnodigen", { exact: true }).click();
  await page.getByLabel("E-mailadres teamlid").fill("fail@example.test");
  await page.getByRole("button", { name: "Uitnodiging versturen" }).click();
});

Then("the planner shows an invitation delivery error", async ({ page }) => {
  await expect(page.getByRole("alert")).toContainText("kon niet per e-mail worden verstuurd");
  await expect(page.locator("#status-message")).not.toHaveText("Uitnodiging per e-mail verstuurd.");
});

Then("the first calendar week starts on this Monday", async ({ page }) => {
  const { monday } = await getCurrentCycleDates(page);
  await expect(page.locator(".calendar-week").first()).toHaveAttribute("data-week-start", monday);
});

Then("two calendar weeks fit side by side on a desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const first = await page.locator(".calendar-week").nth(0).boundingBox();
  const second = await page.locator(".calendar-week").nth(1).boundingBox();
  expect(second.y).toBe(first.y);
  expect(second.x).toBeGreaterThan(first.x);
  const overflow = await page.locator(".calendar-week").first().evaluate((element) => element.scrollWidth > element.clientWidth);
  expect(overflow).toBe(false);
});

Then("member cells are at most 30 pixels tall", async ({ page }) => {
  expect((await page.locator(".member-day").first().boundingBox()).height).toBeLessThanOrEqual(30);
});

let deniedStatus;
When("another account requests this team's data", async ({ page, browser }) => {
  const url = `/api/teams/${new URL(page.url()).searchParams.get("team")}`;
  invitedContext = await browser.newContext({ locale: "nl-NL" });
  invitedPage = await invitedContext.newPage();
  await registerAccount(invitedPage, "Outsider");
  deniedStatus = (await invitedPage.request.get(url)).status();
});
Then("access to the team is denied", async ({}) => {
  expect(deniedStatus).toBe(403);
});

After(async () => {
  if (invitedContext) await invitedContext.close();
  invitedContext = undefined;
  invitedPage = undefined;
});

When("I sign out and submit an incorrect password", async ({ page }) => {
  teamBeforeInvite = { id: new URL(page.url()).searchParams.get("team") };
  await page.getByRole("button", { name: "Uitloggen" }).click();
  await page.getByLabel("Gebruikersnaam", { exact: true }).fill(account.username);
  await page.getByLabel("Wachtwoord", { exact: true }).fill("not-the-right-password");
  await page.getByRole("button", { name: "Inloggen", exact: true }).click();
});

Then("login fails without opening the planner", async ({ page }) => {
  await expect(page.getByRole("alert")).toHaveText("Ongeldige gebruikersnaam of wachtwoord.");
  await expect(page.getByRole("heading", { name: "Inloggen", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Teamkalender", exact: true })).not.toBeVisible();
});

Then("anonymous requests cannot read team data", async ({ request }) => {
  expect((await request.get(`/api/teams/${teamBeforeInvite.id}`)).status()).toBe(401);
});

Given("I open the signed-out planner", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Inloggen", exact: true })).toBeVisible();
});

Then("login and registration are presented in Dutch", async ({ page }) => {
  await expect(page.locator("html")).toHaveAttribute("lang", "nl");
  await expect(page).toHaveTitle("Vakantieplanner");
  await expect(page.getByLabel("Gebruikersnaam", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Wachtwoord", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Account aanmaken", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Account aanmaken", exact: true })).toBeVisible();
  await expect(page.getByLabel("E-mailadres", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Naam", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Registreren", exact: true })).toBeVisible();
  await expect(page.locator("#registration-fields").getByText("Gebruik een wachtwoord van minimaal 12 tekens.")).toBeVisible();
});

Then("calendar navigation and actions are presented in Dutch", async ({ page }) => {
  await expect(page.getByRole("link", { name: "Mijn profiel", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Teamkalender", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Huidige weken", exact: true }).first()).toBeVisible();
  await expect(page.getByLabel("Kalendermaand").first()).toBeVisible();
  await page.getByText("Mijn vakantie vastleggen", { exact: true }).click();
  await expect(page.getByLabel("Begindatum vakantie")).toBeVisible();
  await expect(page.getByRole("button", { name: "Vakantie vastleggen", exact: true })).toBeVisible();
  await page.getByText("Teamlid uitnodigen", { exact: true }).click();
  await expect(page.getByLabel("E-mailadres teamlid")).toBeVisible();
  await expect(page.getByRole("button", { name: "Uitnodiging versturen", exact: true })).toBeVisible();
});

Then("profile setup and workdays are presented in Dutch", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Mijn profiel", exact: true })).toBeVisible();
  await expect(page.getByLabel("Weergavenaam")).toBeVisible();
  await expect(page.getByRole("button", { name: "Profiel opslaan", exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "Werkdagen", exact: true })).toBeVisible();
  for (const day of ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"]) {
    await expect(page.getByRole("checkbox", { name: day, exact: true })).toBeVisible();
  }
  await page.getByRole("checkbox", { name: "Tweewekelijkse planning" }).check();
  await expect(page.getByRole("group", { name: "Week 2", exact: true })).toBeVisible();
  await expect(page.getByText(/^Week 1 begint op maandag/)).toBeVisible();
  await page.getByRole("button", { name: "Werkschema opslaan voor Sam" }).click();
  await expect(page.getByRole("status")).toHaveText("Werkschema opgeslagen.");
});

When("the connection fails while signing in", async ({ page }) => {
  await page.route("**/api/login", (route) => route.abort("connectionrefused"));
  await page.getByLabel("Gebruikersnaam").fill("test");
  await page.getByLabel("Wachtwoord", { exact: true }).fill("test-wachtwoord");
  await page.getByRole("button", { name: "Inloggen", exact: true }).click();
});

Then("the connection error is presented in Dutch", async ({ page }) => {
  await expect(page.getByRole("alert")).toHaveText(
    "Geen verbinding met de server. Controleer je verbinding en probeer het opnieuw.",
  );
});

Then("the calendar navigation is marked as the current page", async ({ page }) => {
  await expect(page.getByRole("link", { name: "Teamkalender", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Mijn profiel", exact: true })).not.toHaveAttribute("aria-current", "page");
});

Then("every week has a readable date-range heading", async ({ page }) => {
  const weeks = page.locator(".calendar-week");
  const captions = page.locator(".week-caption");
  await expect(captions).toHaveCount(await weeks.count());
  const startDate = await weeks.first().getAttribute("data-week-start");
  const expected = await page.evaluate((value) => {
    const start = new Date(`${value}T00:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const format = (date) =>
      date.toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
    return `${format(start)} - ${format(end)}`;
  }, startDate);
  await expect(captions.first()).toHaveText(expected);
  await expect(captions.first()).toBeVisible();
});

Then("the profile navigation is marked as the current page", async ({ page }) => {
  await expect(page.getByRole("link", { name: "Mijn profiel", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Teamkalender", exact: true })).not.toHaveAttribute("aria-current", "page");
});

Then("the profile form can be focused with the keyboard", async ({ page }) => {
  const nameInput = page.getByLabel("Weergavenaam");
  for (let index = 0; index < 20; index += 1) {
    await page.keyboard.press("Tab");
    if (await nameInput.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(nameInput).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("combobox", { name: "Taal", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("combobox", { name: "Schoolvakantieregio", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  const saveButton = page.getByRole("button", { name: "Profiel opslaan", exact: true });
  await expect(saveButton).toBeFocused();
  expect(await saveButton.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
});

When("I view the planner on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
});

Then("the page fits the screen while week tables can scroll", async ({ page }) => {
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width);
  const week = page.locator(".calendar-week").first();
  const horizontalScroll = await week.evaluate((element) => {
    element.scrollLeft = 100;
    return element.scrollLeft;
  });
  expect(horizontalScroll).toBeGreaterThan(0);
});

Then("the calendar actions remain usable", async ({ page }) => {
  await page.getByText("Mijn vakantie vastleggen", { exact: true }).click();
  await page.getByLabel("Begindatum vakantie").fill("2026-06-08");
  await expect(page.getByLabel("Begindatum vakantie")).toHaveValue("2026-06-08");
  await expect(page.getByRole("button", { name: "Vakantie vastleggen", exact: true })).toBeVisible();
});

Then("calendar weeks start on Monday", async ({ page }) => {
  await expect(page.locator(".week-table").first().locator("thead th").nth(1)).toHaveText(
    /^ma\b/i,
  );
});

Then("the planner marks Koningsdag on April 27, 2026", async ({ page }) => {
  await expect(page.locator('.calendar-day-header[data-date="2026-04-27"]')).toContainText(
    "Koningsdag",
  );
});

Then("the planner marks Goede Vrijdag on April 3, 2026", async ({ page }) => {
  await expect(page.locator('.calendar-day-header[data-date="2026-04-03"]')).toContainText(
    "Goede Vrijdag",
  );
});

Then("the planner marks Tweede Paasdag on April 6, 2026", async ({ page }) => {
  await expect(page.locator('.calendar-day-header[data-date="2026-04-06"]')).toContainText(
    "Tweede Paasdag",
  );
});
