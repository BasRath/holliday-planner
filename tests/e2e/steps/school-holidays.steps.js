import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const { Given, When, Then, After } = createBdd();
let team, credentials, before, fixture, sourceRequests, failures, otherContext, invalidRegionResponse;

Given("a team member has school-holiday reference data for {string}", async ({ page }, date) => {
  await page.clock.setFixedTime(new Date(`${date}T12:00:00`));
  credentials = { username: `u-${randomUUID()}`, email: `${randomUUID()}@example.test`,
    name: "Sam", password: "A-test-password-2026!" };
  expect((await page.request.post("/api/register", { data: credentials })).status()).toBe(201);
  const response = await page.request.post("/api/teams", { data: { name: "Product" } });
  expect(response.status()).toBe(201);
  team = await response.json();
  before = await (await page.request.get(`/api/teams/${team.id}`)).json();
  fixture = {
    from: date, until: "2028-01-02", missingYears: [],
    holidays: [
      { name: "Kerstvakantie", schoolYear: "2026-2027", region: "north", startDate: "2026-12-19", endDate: "2027-01-03" },
      { name: "Kerstvakantie", schoolYear: "2026-2027", region: "central", startDate: "2026-12-19", endDate: "2027-01-03" },
      { name: "Kerstvakantie", schoolYear: "2026-2027", region: "south", startDate: "2026-12-19", endDate: "2027-01-03" },
      { name: "Voorjaarsvakantie", schoolYear: "2026-2027", region: "south", startDate: "2027-02-13", endDate: "2027-02-21" },
      { name: "Voorjaarsvakantie", schoolYear: "2026-2027", region: "north", startDate: "2027-02-20", endDate: "2027-02-28" },
      { name: "Voorjaarsvakantie", schoolYear: "2026-2027", region: "central", startDate: "2027-02-20", endDate: "2027-02-28" },
      { name: "Kerstvakantie", schoolYear: "2027-2028", region: "north", startDate: "2027-12-25", endDate: "2028-01-09" },
      { name: "Kerstvakantie", schoolYear: "2027-2028", region: "central", startDate: "2027-12-25", endDate: "2028-01-09" },
      { name: "Kerstvakantie", schoolYear: "2027-2028", region: "south", startDate: "2027-12-25", endDate: "2028-01-09" },
    ],
  };
  sourceRequests = 0;
  failures = 0;
  await page.route("**/api/school-holidays?**", async (route) => {
    sourceRequests += 1;
    if (failures > 0) {
      failures -= 1;
      await route.fulfill({ status: 503, json: { error: "Schoolvakanties konden niet worden geladen." } });
    } else {
      await route.fulfill({ status: 200, json: fixture });
    }
  });
  await page.goto(`/?team=${team.id}`);
  await expect(page.getByRole("heading", { name: "Product", exact: true })).toBeVisible();
});

Given("I save school-holiday region {string} in my profile", async ({ page }, region) => {
  await page.getByRole("link", { name: "Mijn profiel", exact: true }).click();
  await page.getByLabel("Schoolvakantieregio", { exact: true }).selectOption(region);
  await page.getByRole("button", { name: "Profiel opslaan", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Profiel opgeslagen.");
  await page.reload();
  await expect(page.getByLabel("Schoolvakantieregio", { exact: true })).toHaveValue(region);
});
Given("I save the English language in my profile", async ({ page }) => {
  await page.getByRole("link", { name: "Mijn profiel", exact: true }).click();
  await page.getByLabel("Taal", { exact: true }).selectOption("en");
  await page.getByRole("button", { name: "Profiel opslaan", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Profile saved.");
});
Given("the school-holiday source has an unpublished school year", async () => {
  fixture.missingYears = ["2027-2028"];
});
Given("the school-holiday request fails once", async () => { failures = 1; });
Given("one regional school holiday falls outside the displayed period", async () => {
  fixture.holidays = fixture.holidays.filter((entry) => !(entry.schoolYear === "2027-2028" && entry.region === "south"));
});
Given("the browser has a phone-sized viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
});

When("I open school holidays on the calendar page", async ({ page }) => {
  expect(sourceRequests).toBe(0);
  await page.locator("#planner").getByText("Schoolvakanties", { exact: true }).click();
});
When("I reopen school holidays on the calendar page", async ({ page }) => {
  await page.getByRole("link", { name: "Teamkalender", exact: true }).click();
  await page.locator("#planner").getByText("Schoolvakanties", { exact: true }).click();
});
When("I open school holidays on the events page", async ({ page }) => {
  await page.getByRole("link", { name: "Evenementen", exact: true }).click();
  await page.locator("#events-page").getByText("Schoolvakanties", { exact: true }).click();
});
When("I open school holidays on the English events page", async ({ page }) => {
  await page.getByRole("link", { name: "Events", exact: true }).click();
  await page.locator("#events-page").getByText("School holidays", { exact: true }).click();
});
When("I open event school holidays using the keyboard", async ({ page }) => {
  await page.getByRole("link", { name: "Evenementen", exact: true }).click();
  const summary = page.locator("#events-page .school-holidays summary");
  await expect(summary).toBeVisible();
  await summary.focus();
  await expect(summary).toBeFocused();
  await summary.press("Enter");
});
When("I submit an invalid school-holiday region", async ({ page }) => {
  invalidRegionResponse = await page.request.patch(`/api/teams/${team.id}/profile`,
    { data: { name: "Changed", schoolHolidayRegion: "west" } });
});

Then("the reference lists all three school-holiday regions", async ({ page }) => {
  const panel = page.locator("details.school-holidays[open]");
  const table = panel.getByRole("table");
  await expect(table.getByRole("columnheader")).toHaveText(["Schoolvakantie", "Regio Noord", "Regio Midden", "Regio Zuid"]);
  await expect(table.getByRole("rowheader")).toHaveCount(3);
  await expect(table).toContainText("Kerstvakantie");
  await expect(table).toContainText("Voorjaarsvakantie");
  await expect(panel.getByRole("link", { name: "Rijksoverheid" })).toHaveAttribute("href", /rijksoverheid\.nl/);
});
Then("school-holiday dates form a matrix with fixed region columns", async ({ page }) => {
  const table = page.locator("details.school-holidays[open]").getByRole("table");
  await expect(table.getByRole("columnheader")).toHaveText(["Schoolvakantie", "Regio Noord", "Regio Midden", "Regio Zuid"]);
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0).getByRole("rowheader")).toContainText("Kerstvakantie 2026-2027");
  await expect(rows.nth(1).getByRole("rowheader")).toContainText("Voorjaarsvakantie 2026-2027");
  await expect(rows.nth(2).getByRole("rowheader")).toContainText("Kerstvakantie 2027-2028");
  await expect(rows.nth(0).getByRole("cell").nth(0)).toHaveText(/19 dec 2026\s*–\s*3 jan 2027/);
  await expect(rows.nth(1).getByRole("cell").nth(0)).toHaveText("20–28 feb 2027");
  await expect(rows.nth(1).getByRole("cell").nth(1)).toHaveText("20–28 feb 2027");
  await expect(rows.nth(1).getByRole("cell").nth(2)).toHaveText("13–21 feb 2027");
});
Then("the missing regional date is identified as outside the period", async ({ page }) => {
  const panel = page.locator("details.school-holidays[open]");
  const row = panel.getByRole("row").filter({ hasText: "Kerstvakantie 2027-2028" });
  await expect(row.getByRole("cell").nth(2)).toHaveText("—");
  await expect(row.getByRole("cell").nth(2)).toHaveAttribute("aria-label", "Buiten deze periode");
  await expect(panel).toContainText("Buiten deze periode");
});
Then("the reference lists only the northern school-holiday region", async ({ page }) => {
  const table = page.locator("details.school-holidays[open]").getByRole("table");
  await expect(table.getByRole("columnheader")).toHaveText(["Schoolvakantie", "Regio Noord"]);
  await expect(table.getByRole("rowheader")).toHaveCount(3);
});
Then("the reference explains that schools may use different dates", async ({ page }) => {
  await expect(page.locator("details.school-holidays[open]")).toContainText("scholen kunnen afwijken");
});
Then("no personal holidays or team events have been added", async ({ page }) => {
  const after = await (await page.request.get(`/api/teams/${team.id}`)).json();
  expect(after.members).toEqual(before.members);
  expect(after.events).toEqual(before.events);
});
Then("the school-holiday region remains saved after signing in elsewhere", async ({ browser, baseURL }) => {
  otherContext = await browser.newContext({ baseURL, locale: "nl-NL" });
  expect((await otherContext.request.post("/api/login", { data: credentials })).status()).toBe(200);
  const me = await (await otherContext.request.get("/api/me")).json();
  expect(me.user.schoolHolidayRegion).toBe("north");
});
Then("the preferred region remains active after switching teams", async ({ page }) => {
  const response = await page.request.post("/api/teams", { data: { name: "Other" } });
  expect(response.status()).toBe(201);
  const secondTeam = await response.json();
  await page.reload();
  await page.getByLabel("Team kiezen", { exact: true }).selectOption(secondTeam.id);
  await expect(page.getByRole("heading", { name: "Other", exact: true })).toBeVisible();
  await page.locator("#planner").getByText("Schoolvakanties", { exact: true }).click();
  const panel = page.locator("#planner details.school-holidays[open]");
  await expect(panel.getByRole("columnheader")).toHaveText(["Schoolvakantie", "Regio Noord"]);
  await expect(panel.getByRole("rowheader")).toHaveCount(3);
});
Then("the reference warns that the overview is incomplete", async ({ page }) => {
  await expect(page.locator("details.school-holidays[open]")).toContainText("het overzicht is onvolledig");
});
Then("the reference shows an error and can be retried", async ({ page }) => {
  const panel = page.locator("details.school-holidays[open]");
  await expect(panel.getByRole("alert")).toContainText("Schoolvakanties konden niet worden geladen.");
  await panel.getByRole("button", { name: "Opnieuw proberen" }).click();
  await expect(panel.getByRole("rowheader")).toHaveCount(3);
  expect(sourceRequests).toBe(2);
});
Then("the school-holiday reference is displayed in English for all regions", async ({ page }) => {
  const panel = page.locator("details.school-holidays[open]");
  await expect(panel).toContainText("Christmas holiday");
  await expect(panel).toContainText(/20\s*–\s*28 Feb 2027/);
  for (const label of ["North", "Central", "South"]) await expect(panel).toContainText(label);
  await expect(panel).toContainText("schools may use different dates");
  await expect(panel.getByRole("columnheader")).toHaveText(["Holiday", "North", "Central", "South"]);
  await expect(panel.getByRole("rowheader")).toHaveCount(3);
});
Then("the school-holiday panel fits the viewport", async ({ page }) => {
  const panel = page.locator("#events-page details.school-holidays");
  const width = await panel.evaluate((element) => ({ scroll: element.scrollWidth, client: element.clientWidth }));
  expect(width.scroll).toBeLessThanOrEqual(width.client);
  const scroller = panel.getByRole("region", { name: "Schoolvakanties" });
  expect(await scroller.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  await scroller.focus();
  await scroller.press("ArrowRight");
  await expect.poll(() => scroller.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
});
Then("the preference is rejected without changing the account", async ({ page }) => {
  expect(invalidRegionResponse.status()).toBe(400);
  const { user } = await (await page.request.get("/api/me")).json();
  expect(user.name).toBe("Sam");
  expect(user.schoolHolidayRegion).toBe("all");
});
Then("an anonymous browser cannot access school holidays", async ({ browser, baseURL }) => {
  otherContext = await browser.newContext({ baseURL });
  expect((await otherContext.request.get("/api/school-holidays?from=2027-01-02")).status()).toBe(401);
});
After(async () => {
  if (otherContext) await otherContext.close();
  otherContext = undefined;
});
