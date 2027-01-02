import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const { Given, When, Then, After } = createBdd();
let context, planner, team, language, snapshots, popup, releaseRequest, firstRequest, credentials;

const labels = {
  nl: { profile: "Mijn profiel", events: "Evenementen", calendar: "Teamkalender", mark: "V" },
  en: { profile: "My profile", events: "Events", calendar: "Team calendar", mark: "H" },
};

Given("a {string} browser has a team account with saved language {string} at {int} pixels",
  async ({ browser, baseURL }, locale, savedLanguage, width) => {
    language = savedLanguage;
    context = await browser.newContext({ baseURL, locale, viewport: { width, height: 900 } });
    planner = await context.newPage();
    credentials = { username: `u-${randomUUID()}`, email: `${randomUUID()}@example.test`,
      name: "Sam", password: "A-test-password-2026!" };
    expect((await context.request.post("/api/register", { data: credentials })).status()).toBe(201);
    const response = await context.request.post("/api/teams", { data: { name: "Product" } });
    expect(response.status()).toBe(201);
    team = await response.json();
    expect((await context.request.post("/api/teams", { data: { name: "Other" } })).status()).toBe(201);
    expect((await context.request.patch(`/api/teams/${team.id}/profile`,
      { data: { name: "Sam", language } })).status()).toBe(200);
    await planner.goto(`/?team=${team.id}`);
    await expect(planner.locator("html")).toHaveAttribute("lang", language);
    await expect(planner.locator("#team-switch-wrap")).toBeVisible();
    await expect(planner.locator(".brand-mark")).toHaveText(labels[language].mark);
    await planner.evaluate(() => {
      const brand = document.querySelector(".brand");
      window.headerProbe = { document, header: document.querySelector(".topbar"), brand,
        mark: document.querySelector(".brand-mark"), initialText: brand.textContent, changes: [] };
      new MutationObserver(() => {
        if (brand.textContent !== window.headerProbe.initialText) window.headerProbe.changes.push(brand.textContent);
      }).observe(brand, { childList: true, characterData: true, subtree: true });
    });
    snapshots = [await takeSnapshot()];
  });

async function takeSnapshot() {
  return planner.evaluate(() => {
    const probe = window.headerProbe;
    if (!probe) return { persistent: false };
    const bounds = Object.fromEntries([".topbar", ".brand", "#team-header", "#team-switch-wrap", "#account-nav"]
      .map((selector) => {
        const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
        return [selector, { x, y, width, height }];
      }));
    const currentLink = document.querySelector('#account-nav a[aria-current="page"]');
    return { persistent: probe.document === document && probe.header === document.querySelector(".topbar") &&
        probe.brand === document.querySelector(".brand") && probe.mark === document.querySelector(".brand-mark"),
      language: document.documentElement.lang, mark: document.querySelector(".brand-mark").textContent,
      brand: document.querySelector(".brand").textContent, changes: [...probe.changes],
      bounds, path: location.pathname, team: new URLSearchParams(location.search).get("team"),
      currentLink: currentLink?.id };
  });
}

async function openPage(name) {
  await planner.getByRole("link", { name: labels[language][name], exact: true }).click();
  const selector = { profile: "#profile-page", events: "#events-page", calendar: "#planner" }[name];
  await expect(planner.locator(selector)).toBeVisible();
  await expect(planner.locator(`#${{ profile: "profile", events: "events", calendar: "calendar" }[name]}-link`))
    .toHaveAttribute("aria-current", "page");
  snapshots.push(await takeSnapshot());
}

When("I navigate between the profile, events and calendar pages", async () => {
  await openPage("profile");
  await openPage("events");
  await openPage("calendar");
});

When("I navigate between pages using the links and browser history", async () => {
  await openPage("profile");
  await openPage("events");
  await planner.goBack();
  await expect(planner.locator("#profile-page")).toBeVisible();
  await expect(planner.locator("#profile-link")).toHaveAttribute("aria-current", "page");
  snapshots.push(await takeSnapshot());
  await planner.goBack();
  await expect(planner.locator("#planner")).toBeVisible();
  await expect(planner.locator("#calendar-link")).toHaveAttribute("aria-current", "page");
  snapshots.push(await takeSnapshot());
  await planner.goForward();
  await expect(planner.locator("#profile-page")).toBeVisible();
  await expect(planner.locator("#profile-link")).toHaveAttribute("aria-current", "page");
  snapshots.push(await takeSnapshot());
});

Then("the same header remains in the same position and language on every page", async () => {
  const first = snapshots[0];
  for (const snapshot of snapshots) {
    expect(snapshot.persistent).toBe(true);
    expect(snapshot.language).toBe(language);
    expect(snapshot.mark).toBe(labels[language].mark);
    expect(snapshot.brand).toBe(first.brand);
    expect(snapshot.changes).toEqual([]);
    expect(snapshot.bounds).toEqual(first.bounds);
  }
});

Then("each page keeps the selected team and marks its navigation link", async () => {
  for (const snapshot of snapshots) {
    expect(snapshot.team).toBe(team.id);
    expect(snapshot.currentLink).toBe({ "/": "calendar-link", "/profile": "profile-link", "/events": "events-link" }[snapshot.path]);
  }
});

Given("an event is added from another session", async () => {
  const year = new Date().getFullYear();
  expect((await context.request.post(`/api/teams/${team.id}/events`, { data: {
    name: "Other session event", date: `${year}-06-10`, endDate: `${year}-06-10`,
  } })).status()).toBe(201);
});
When("I open the events page using the header", async () => { await openPage("events"); });
Then("the new event is visible without replacing the header", async () => {
  await expect(planner.locator("#events-list")).toContainText("Other session event");
  expect((await takeSnapshot()).persistent).toBe(true);
});

Given("loading team data for navigation fails", async () => {
  await planner.route(`**/api/teams/${team.id}`, (route) => route.abort("connectionrefused"));
});
When("I open the profile page using the header", async () => {
  await planner.getByRole("link", { name: labels[language].profile, exact: true }).click();
});
Then("the calendar and header remain visible with a navigation error", async () => {
  await expect(planner.getByRole("alert")).toContainText("Geen verbinding met de server.");
  await expect(planner.locator("#planner")).toBeVisible();
  expect(new URL(planner.url()).pathname).toBe("/");
  expect((await takeSnapshot()).persistent).toBe(true);
});
Given("I have visited the profile and events pages", async () => {
  await openPage("profile");
  await openPage("events");
});
Given("the next team request during navigation fails", async () => {
  let first = true;
  await planner.route(`**/api/teams/${team.id}`, (route) => {
    if (first) {
      first = false;
      return route.abort("connectionrefused");
    }
    return route.continue();
  });
});
When("I go back to the profile using browser history", async () => {
  await planner.goBack();
  await expect(planner.getByRole("alert")).toContainText("Geen verbinding met de server.");
});
Then("I can retry the profile link without replacing the header", async () => {
  await openPage("profile");
  await expect(planner.getByRole("alert")).toBeHidden();
  expect((await takeSnapshot()).persistent).toBe(true);
});
Given("the session expires", async () => {
  expect((await context.request.post("/api/logout", { data: {} })).status()).toBe(200);
});
Then("I can sign in again to the selected team's profile", async () => {
  await expect(planner.locator("#auth")).toBeVisible();
  await planner.locator("#username").fill(credentials.username);
  await planner.locator("#password").fill(credentials.password);
  await planner.locator("#auth-submit").click();
  await expect(planner.locator("#profile-name")).toHaveValue("Sam");
  expect(new URL(planner.url()).pathname).toBe("/profile");
  expect(new URL(planner.url()).searchParams.get("team")).toBe(team.id);
});

Given("the first team request during navigation is delayed", async () => {
  let markStarted;
  firstRequest = new Promise((resolve) => { markStarted = resolve; });
  let delayed = false;
  await planner.route(`**/api/teams/${team.id}`, async (route) => {
    if (!delayed) {
      delayed = true;
      markStarted();
      await new Promise((resolve) => { releaseRequest = resolve; });
    }
    await route.continue();
  });
});
When("I choose the profile and then the events page before that request completes", async () => {
  await planner.getByRole("link", { name: labels[language].profile, exact: true }).click();
  await firstRequest;
  await openPage("events");
  const response = planner.waitForResponse((result) => result.url().endsWith(`/api/teams/${team.id}`));
  releaseRequest();
  releaseRequest = undefined;
  await response;
});
Then("the events page remains selected after the earlier request finishes", async () => {
  await expect(planner.locator("#events-page")).toBeVisible();
  await expect(planner.locator("#events-link")).toHaveAttribute("aria-current", "page");
  expect(new URL(planner.url()).pathname).toBe("/events");
  expect((await takeSnapshot()).persistent).toBe(true);
});

Given("loading profile settings is delayed", async () => {
  let markStarted;
  firstRequest = new Promise((resolve) => { markStarted = resolve; });
  await planner.route(`**/api/teams/${team.id}/calendar-settings`, async (route) => {
    markStarted();
    await new Promise((resolve) => { releaseRequest = resolve; });
    await route.fulfill({ json: { mode: "individual" } });
  });
});
When("I start editing my profile before its settings finish loading", async () => {
  await planner.getByRole("link", { name: labels[language].profile, exact: true }).click();
  await firstRequest;
  await planner.locator("#profile-name").fill("Samuel");
  releaseRequest();
  releaseRequest = undefined;
});
Then("my typed profile name and focus are preserved", async () => {
  await expect(planner.locator("#calendar-sharing")).toHaveValue("individual");
  await expect(planner.locator("#profile-name")).toHaveValue("Samuel");
  await expect(planner.locator("#profile-name")).toBeFocused();
});

Given("loading profile settings fails after a delay", async () => {
  let markStarted;
  firstRequest = new Promise((resolve) => { markStarted = resolve; });
  await planner.route(`**/api/teams/${team.id}/calendar-settings`, async (route) => {
    markStarted();
    await new Promise((resolve) => { releaseRequest = resolve; });
    await route.abort("connectionrefused");
  });
});
When("I reopen the active profile link before its settings finish loading", async () => {
  await planner.getByRole("link", { name: labels[language].profile, exact: true }).click();
  await firstRequest;
  await planner.getByRole("link", { name: labels[language].profile, exact: true }).click();
  releaseRequest();
  releaseRequest = undefined;
});
Then("the profile settings error is displayed", async () => {
  await expect(planner.getByRole("alert")).toContainText("Geen verbinding met de server.");
  await expect(planner.locator("#profile-page")).toBeVisible();
});

When("I open the profile link in a new tab", async () => {
  const opened = context.waitForEvent("page");
  await planner.getByRole("link", { name: labels[language].profile, exact: true }).click({ modifiers: ["ControlOrMeta"] });
  popup = await opened;
});
Then("the new tab opens the selected team's profile", async () => {
  await expect(popup.locator("#profile-name")).toHaveValue("Sam");
  expect(new URL(popup.url()).pathname).toBe("/profile");
  expect(new URL(popup.url()).searchParams.get("team")).toBe(team.id);
  expect((await takeSnapshot()).persistent).toBe(true);
});

When("I activate the events link using the keyboard", async () => {
  const link = planner.getByRole("link", { name: labels[language].events, exact: true });
  await link.focus();
  await link.press("Enter");
  await expect(planner.locator("#events-page")).toBeVisible();
});
Then("keyboard focus moves to the events page", async () => {
  await expect(planner.locator("main")).toBeFocused();
  await planner.keyboard.press("Tab");
  await expect(planner.locator("#events-year")).toBeFocused();
  expect((await takeSnapshot()).persistent).toBe(true);
});

After(async () => {
  if (releaseRequest) releaseRequest();
  if (context) await context.close();
  context = undefined;
  releaseRequest = undefined;
});
