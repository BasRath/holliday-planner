import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const { Given, When, Then, After } = createBdd();
let user, teams, other, otherContext, secondContext, invitationURL, unconfirmedResponses, sharingResponses;
const password = "A-test-password-2026!";
const account = (name) => ({ username: `u-${randomUUID()}`, email: `${randomUUID()}@example.test`, name, password });

async function createUser(request, name) {
  const credentials = account(name);
  expect((await request.post("/api/register", { data: credentials })).status()).toBe(201);
  return credentials;
}

async function createTeam(request, name) {
  const response = await request.post("/api/teams", { data: { name } });
  expect(response.status()).toBe(201);
  return response.json();
}

async function invite(request, team, email, baseURL) {
  expect((await request.post(`/api/teams/${team.id}/invitations`, { data: { email } })).status()).toBe(201);
  const messages = await (await request.get(`http://127.0.0.1:${Number(new URL(baseURL).port) + 2}/messages`)).json();
  const message = messages.filter((item) => item.to.includes(email)).at(-1);
  expect(message).toBeDefined();
  return message.text.match(/http:\/\/[^\s]+/)[0];
}

async function accept(request, link) {
  const token = new URL(link).searchParams.get("invite");
  const response = await request.post("/api/invitations/accept", { data: { token } });
  expect(response.status()).toBe(200);
}

async function setup({ page, browser, baseURL }, withOther = false, twoTeams = false) {
  user = await createUser(page.request, "Sam");
  teams = [await createTeam(page.request, "Product")];
  if (twoTeams) teams.push(await createTeam(page.request, "Support"));
  if (withOther) {
    otherContext = await browser.newContext({ baseURL, locale: "nl-NL" });
    other = await createUser(otherContext.request, "Taylor");
    const link = await invite(page.request, teams[0], other.email, baseURL);
    await accept(otherContext.request, link);
  }
  await page.goto(`/profile?team=${teams[0].id}`);
  await expect(page.getByRole("heading", { name: "Mijn profiel", exact: true })).toBeVisible();
}

async function member(request, team, name = "Sam") {
  const response = await request.get(`/api/teams/${team.id}`);
  expect(response.status()).toBe(200);
  return (await response.json()).members.find((item) => item.name === name);
}

async function setDay(request, team, status) {
  const current = await member(request, team);
  const response = await request.patch(`/api/teams/${team.id}/members/${current.id}/days/2026-06-08`, { data: { status } });
  expect(response.status()).toBe(200);
}

async function chooseSeparate(page, team) {
  await page.goto(`/profile?team=${team.id}`);
  await page.getByLabel("Kalendergegevens voor dit team").selectOption("individual");
  await expect(page.getByRole("status")).toContainText("opgeslagen");
}

async function leaveDialog(page) {
  await page.getByRole("button", { name: "Team verlaten", exact: true }).click();
  return page.getByRole("dialog", { name: "Team verlaten", exact: true });
}

Given("I have a team with another member", async ({ page, browser, baseURL }) => setup({ page, browser, baseURL }, true));
Given("I have a team named {string}", async ({ page }, name) => {
  user = await createUser(page.request, "Sam");
  teams = [await createTeam(page.request, name)];
  await page.goto(`/profile?team=${teams[0].id}`);
  await expect(page.getByRole("heading", { name: "Mijn profiel", exact: true })).toBeVisible();
});
Given("I have two teams and another member in the first team", async ({ page, browser, baseURL }) => setup({ page, browser, baseURL }, true, true));
Given("I have two teams with shared calendar data", async ({ page, browser, baseURL }) => setup({ page, browser, baseURL }, false, true));
Given("I have two teams with another member in the second team", async ({ page, browser, baseURL }) => {
  await setup({ page, browser, baseURL }, false, true);
  otherContext = await browser.newContext({ baseURL, locale: "nl-NL" });
  other = await createUser(otherContext.request, "Taylor");
  await accept(otherContext.request, await invite(page.request, teams[1], other.email, baseURL));
});
Given("I am the only member of a team with an event", async ({ page, browser, baseURL }) => {
  await setup({ page, browser, baseURL });
  expect((await page.request.post(`/api/teams/${teams[0].id}/events`,
    { data: { name: "Teamdag", date: "2026-06-08" } })).status()).toBe(201);
});
Given("I have two teams with different personal calendar data", async ({ page, browser, baseURL }) => {
  await setup({ page, browser, baseURL }, false, true);
  await setDay(page.request, teams[0], "leave");
  await chooseSeparate(page, teams[1]);
  await setDay(page.request, teams[1], "study");
  await page.reload();
});
Given("I have saved personal calendar data", async ({ page }) => {
  const current = await member(page.request, teams[0]);
  expect((await page.request.patch(`/api/teams/${teams[0].id}/members/${current.id}/schedule`, {
    data: { workingDays: [1, 3], biweeklyWorkingDays: [1, 3], isBiweekly: false },
  })).status()).toBe(200);
  expect((await page.request.post(`/api/teams/${teams[0].id}/holidays`, {
    data: { memberId: current.id, startDate: "2026-06-09", endDate: "2026-06-10" },
  })).status()).toBe(201);
  await setDay(page.request, teams[0], "study");
});
Given("I make the second team's calendar data independent", async ({ page }) => chooseSeparate(page, teams[1]));
Given("I open the second membership profile", async ({ page }) => page.goto(`/profile?team=${teams[1].id}`));
Given("I open the membership profile for {string}", async ({ page }, name) => {
  const team = teams.find((item) => item.name === name);
  expect(team).toBeDefined();
  if (team.id !== teams[0].id) await page.getByLabel("Team kiezen").selectOption(team.id);
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
});
Given("I open the {string} team page", async ({ page }, name) => {
  const paths = { calendar: "/", profile: "/profile", events: "/events" };
  await page.goto(`${paths[name]}?team=${teams[0].id}`);
});
Given("team {string} has an event named {string} on {string}", async ({ page }, teamName, name, date) => {
  const team = teams.find((item) => item.name === teamName);
  expect(team).toBeDefined();
  expect((await page.request.post(`/api/teams/${team.id}/events`, { data: { name, date } })).status()).toBe(201);
});
Given("I clear the calendar month", async ({ page }) => {
  await page.getByLabel("Kalendermaand").first().fill("");
});
Given("I have invited an existing account to another team", async ({ baseURL }) => {
  teams.push(await createTeam(otherContext.request, "Support"));
  invitationURL = await invite(otherContext.request, teams[1], user.email, baseURL);
});
Given("I sign out of my account for the invitation", async ({ page }) => {
  expect((await page.request.post("/api/logout", { data: {} })).status()).toBe(200);
});
Given("I am signed in on another device", async ({ browser, baseURL }) => {
  secondContext = await browser.newContext({ baseURL, locale: "nl-NL" });
  expect((await secondContext.request.post("/api/login", { data: user })).status()).toBe(200);
});
Given("I use the English interface", async ({ page }) => {
  expect((await page.request.patch(`/api/teams/${teams[0].id}/profile`,
    { data: { name: "Sam", language: "en" } })).status()).toBe(200);
});
When("I open the membership profile", async ({ page }) => {
  await page.goto(`/profile?team=${teams[0].id}`);
});
When("I open my profile from team navigation", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Nieuw team aanmaken", exact: true })).toBeHidden();
  await page.getByRole("link", { name: "Mijn profiel", exact: true }).click();
});
When("I switch to team {string}", async ({ page }, name) => {
  const team = teams.find((item) => item.name === name);
  expect(team).toBeDefined();
  await page.getByLabel("Team kiezen").selectOption(team.id);
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
});
When("I try to switch to team {string}", async ({ page }, name) => {
  const team = teams.find((item) => item.name === name);
  expect(team).toBeDefined();
  await page.getByLabel("Team kiezen").selectOption(team.id);
});
When("I open a team calendar with an invalid month in the link", async ({ page }) => {
  await page.goto(`/?team=${teams[0].id}&calendarView=month&calendarMonth=2026-99`);
});
When("I cancel leaving the team", async ({ page }) => {
  const dialog = await leaveDialog(page);
  await dialog.getByRole("button", { name: "Annuleren" }).click();
});
When("I open the leave confirmation", async ({ page }) => {
  await leaveDialog(page);
});
When("I open the welcome page", async ({ page }) => {
  await page.goto("/");
});
When("I open the English leave confirmation", async ({ page }) => {
  await page.getByRole("button", { name: "Leave team", exact: true }).click();
});
When("I open the new team dialog", async ({ page }) => {
  await page.getByRole("button", { name: "Nieuw team aanmaken", exact: true }).click();
});
When("I open the English new team dialog", async ({ page }) => {
  await page.getByRole("button", { name: "Create a new team", exact: true }).click();
});
When("I confirm creating a new team named {string}", async ({ page }, name) => {
  await page.getByRole("button", { name: "Nieuw team aanmaken", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Nieuw team aanmaken", exact: true });
  await dialog.getByLabel("Naam nieuw team", { exact: true }).fill(name);
  await dialog.getByRole("button", { name: "Team aanmaken", exact: true }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
});
When("I cancel the new team dialog after entering a name", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Nieuw team aanmaken", exact: true });
  await dialog.getByLabel("Naam nieuw team", { exact: true }).fill("Niet aanmaken");
  await dialog.getByRole("button", { name: "Annuleren", exact: true }).click();
  await expect(dialog).toBeHidden();
});
When("I submit the new team dialog without a name", async ({ page }) => {
  await page.getByRole("dialog", { name: "Nieuw team aanmaken", exact: true })
    .getByRole("button", { name: "Team aanmaken", exact: true }).click();
});
When("I confirm a new team while its creation request is delayed", async ({ page }) => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  let requests = 0;
  await page.route("**/api/teams", async (route) => {
    requests += 1;
    await pending;
    await route.continue();
  });
  const dialog = page.getByRole("dialog", { name: "Nieuw team aanmaken", exact: true });
  await dialog.getByLabel("Naam nieuw team", { exact: true }).fill("Planning");
  await dialog.getByRole("button", { name: "Team aanmaken", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Team aanmaken", exact: true })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Annuleren", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  release();
  await expect(page.getByRole("heading", { name: "Planning", exact: true })).toBeVisible();
  expect(requests).toBe(1);
});
When("creating the new team fails", async ({ page }) => {
  await page.route("**/api/teams", (route) => route.abort("connectionrefused"));
  const dialog = page.getByRole("dialog", { name: "Nieuw team aanmaken", exact: true });
  await dialog.getByLabel("Naam nieuw team", { exact: true }).fill("Nieuwe afdeling");
  await dialog.getByRole("button", { name: "Team aanmaken", exact: true }).click();
});
When("I leave the team without deleting my account", async ({ page }) => {
  const dialog = await leaveDialog(page);
  await dialog.getByRole("button", { name: "Definitief verlaten" }).click();
  await page.waitForURL((url) => url.pathname === "/");
});
When("I leave and delete my account with my password", async ({ page }) => {
  const dialog = await leaveDialog(page);
  await dialog.getByLabel("Ook mijn account verwijderen").check();
  await dialog.getByLabel("Huidig wachtwoord").fill(password);
  await dialog.getByRole("button", { name: "Account definitief verwijderen" }).click();
  await expect(page.getByRole("heading", { name: "Inloggen", exact: true })).toBeVisible();
});
When("I attempt account deletion with an incorrect password", async ({ page }) => {
  const dialog = await leaveDialog(page);
  await dialog.getByLabel("Ook mijn account verwijderen").check();
  await dialog.getByLabel("Huidig wachtwoord").fill("not-the-password");
  await dialog.getByRole("button", { name: "Account definitief verwijderen" }).click();
});
When("I change the profile language to English", async ({ page }) => {
  await page.getByLabel("Taal", { exact: true }).selectOption("en");
  await page.getByRole("button", { name: "Profiel opslaan" }).click();
  await expect(page.getByRole("status")).toHaveText("Profile saved.");
});
When("I accept an invitation to another team", async ({ page, baseURL }) => {
  teams.push(await createTeam(otherContext.request, "Support"));
  invitationURL = await invite(otherContext.request, teams[1], user.email, baseURL);
  await page.goto(invitationURL);
  await page.getByRole("button", { name: "Uitnodiging accepteren" }).click();
});
When("the wrong account attempts to accept the invitation", async () => {
  const token = new URL(invitationURL).searchParams.get("invite");
  expect((await otherContext.request.post("/api/invitations/accept", { data: { token } })).status()).toBe(403);
});
When("I sign in through the invitation and accept it", async ({ page }) => {
  await page.goto(invitationURL);
  await page.getByRole("button", { name: "Ik heb al een account" }).click();
  await page.getByLabel("Gebruikersnaam", { exact: true }).fill(user.username);
  await page.getByLabel("Wachtwoord", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Inloggen", exact: true }).click();
  await page.getByRole("button", { name: "Uitnodiging accepteren" }).click();
});
When("I change a personal calendar day in the first team", async ({ page }) => setDay(page.request, teams[0], "study"));
When("I change a personal calendar day in the second team", async ({ page }) => setDay(page.request, teams[1], "study"));
When("I change my account display name in the profile", async ({ page }) => {
  await page.getByLabel("Weergavenaam").fill("Samuel");
  await page.getByRole("button", { name: "Profiel opslaan" }).click();
  await expect(page.getByRole("status")).toHaveText("Profiel opgeslagen.");
});
async function merge(page, confirm) {
  await page.getByLabel("Kalendergegevens voor dit team").selectOption("shared");
  const dialog = page.getByRole("dialog", { name: "Kalendergegevens delen" });
  await dialog.getByLabel("Team als basis").selectOption(teams[1].id);
  await dialog.getByRole("button", { name: confirm ? "Delen bevestigen" : "Annuleren" }).click();
}
When("I choose the second team as the basis for shared data", async ({ page }) => merge(page, true));
When("I cancel sharing after choosing the second team as the basis", async ({ page }) => merge(page, false));
When("I submit invalid requests to share calendar data", async ({ page }) => {
  const url = `/api/teams/${teams[1].id}/calendar-settings`;
  sharingResponses = await Promise.all([
    page.request.patch(url, { data: { mode: "shared", baseTeamId: teams[1].id } }),
    page.request.patch(url, { data: { mode: "shared", baseTeamId: "not-a-member", confirm: true } }),
  ]);
});
When("the other member attempts to remove my membership and account", async ({ page }) => {
  const own = await member(page.request, teams[0]);
  expect((await otherContext.request.delete(`/api/teams/${teams[0].id}/members/${own.id}`,
    { data: { confirm: true } })).status()).toBe(404);
  expect((await otherContext.request.delete(`/api/users/${own.userId}`, { data: { confirm: true } })).status()).toBe(404);
});
When("I submit leave and deletion requests without confirmation", async ({ page }) => {
  unconfirmedResponses = await Promise.all([
    page.request.delete(`/api/teams/${teams[0].id}/membership`, { data: {} }),
    page.request.delete("/api/account", { data: { password } }),
  ]);
});
Then("I remain a member of my team", async ({ page }) => expect(await member(page.request, teams[0])).toBeTruthy());
Then("the leave confirmation names {string}", async ({ page }, name) => {
  const dialog = page.getByRole("dialog", { name: "Team verlaten", exact: true });
  await expect(dialog.locator("#leave-team-name")).toHaveText(name);
  await expect(dialog).toContainText(name);
});
Then("the team name is shown as plain text", async ({ page }) => {
  await expect(page.locator("#leave-team-name b")).toHaveCount(0);
});
Then("the English leave confirmation names {string}", async ({ page }, name) => {
  const dialog = page.getByRole("dialog", { name: "Leave team", exact: true });
  await expect(dialog).toContainText("You are about to leave this team:");
  await expect(dialog.locator("#leave-team-name")).toHaveText(name);
});
Then("both team memberships remain unchanged", async ({ page }) => {
  const me = await (await page.request.get("/api/me")).json();
  expect(me.teams.map((team) => team.id).sort()).toEqual(teams.map((team) => team.id).sort());
});
Then("team creation is under team membership and not in the navigation", async ({ page }) => {
  const profile = page.locator("#profile-page");
  const button = profile.getByRole("button", { name: "Nieuw team aanmaken", exact: true });
  await expect(button).toBeVisible();
  await expect(page.locator("#account-nav").getByRole("button", { name: "Nieuw team aanmaken", exact: true })).toHaveCount(0);
  const heading = await button.evaluate((element) => {
    let node = element;
    while (node.parentElement && node.parentElement.id !== "profile-page") node = node.parentElement;
    let sibling = node.previousElementSibling;
    while (sibling && sibling.tagName !== "H2") sibling = sibling.previousElementSibling;
    return sibling?.textContent;
  });
  expect(heading).toBe("Teamlidmaatschap");
});
Then("I remain on the {string} calendar with a month validation error", async ({ page }, name) => {
  const team = teams.find((item) => item.name === name);
  expect(team).toBeDefined();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByLabel("Team kiezen")).toHaveValue(team.id);
  await expect(page.locator("#error-message")).toContainText("Kies eerst een geldige kalendermaand.");
});
Then("the calendar shows the current weeks and a range error", async ({ page }) => {
  await expect(page.locator("#planner")).toBeVisible();
  await expect(page.locator(".calendar-week")).toHaveCount(6);
  await expect(page.locator("#error-message")).toContainText("De kalenderweergave of maand is ongeldig.");
  const url = new URL(page.url());
  expect(url.searchParams.has("calendarView")).toBe(false);
  expect(url.searchParams.has("calendarMonth")).toBe(false);
});
Then("I remain on the {string} team page", async ({ page }, name) => {
  const paths = { profile: "/profile", events: "/events" };
  expect(new URL(page.url()).pathname).toBe(paths[name]);
  await expect(page.locator(name === "profile" ? "#profile-page" : "#events-page")).toBeVisible();
});
Then("the dialog warns that a new team will be created", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Nieuw team aanmaken", exact: true });
  await expect(dialog).toContainText("Je maakt een nieuw team aan");
  await expect(dialog.getByLabel("Naam nieuw team", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Annuleren" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Team aanmaken", exact: true })).toBeVisible();
});
Then("I can create my first team from the welcome form", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Nieuw team aanmaken", exact: true })).toBeHidden();
  await page.getByLabel("Teamnaam", { exact: true }).fill("Eerste team");
  await page.getByRole("button", { name: "Team aanmaken", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Eerste team", exact: true })).toBeVisible();
});
Then("the English dialog warns that a new team will be created", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Create a new team", exact: true });
  await expect(dialog).toContainText("You are creating a new team");
  await expect(dialog.getByLabel("New team name", { exact: true })).toBeVisible();
});
Then("the new team dialog shows an error and retains the name", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Nieuw team aanmaken", exact: true });
  await expect(dialog.getByRole("alert")).toContainText("Geen verbinding met de server.");
  await expect(dialog.getByLabel("Naam nieuw team", { exact: true })).toHaveValue("Nieuwe afdeling");
  await expect(dialog.getByRole("button", { name: "Team aanmaken", exact: true })).toBeEnabled();
});
Then("the new team name is required", async ({ page }) => {
  const input = page.getByRole("dialog", { name: "Nieuw team aanmaken", exact: true })
    .getByLabel("Naam nieuw team", { exact: true });
  await expect(input).toBeVisible();
  expect(await input.evaluate((element) => element.validity.valueMissing)).toBe(true);
});
Then("I am a member of the new team and both previous teams", async ({ page }) => {
  const me = await (await page.request.get("/api/me")).json();
  expect(me.teams).toHaveLength(3);
  for (const team of teams) expect(me.teams.some((item) => item.id === team.id)).toBe(true);
  const newTeam = me.teams.find((item) => item.name === "Planning");
  expect(newTeam).toBeDefined();
  expect(new URL(page.url()).searchParams.get("team")).toBe(newTeam.id);
  await expect(page.getByLabel("Team kiezen")).toHaveValue(newTeam.id);
  await expect(page.getByLabel("Team kiezen").locator("option")).toHaveText(["Product", "Support", "Planning"]);
  teams.push(newTeam);
});
Then("the new team shows my shared personal calendar data", async ({ page }) => {
  const current = await member(page.request, teams[2]);
  expect(current.workingDays).toEqual([1, 3]);
  expect(current.dayOverrides["2026-06-08"]).toBe("study");
  expect(current.holidays).toEqual(expect.arrayContaining([expect.objectContaining({ startDate: "2026-06-09" })]));
});
Then("my account stays active and access to that team is denied", async ({ page }) => {
  expect((await page.request.get("/api/me")).status()).toBe(200);
  expect((await page.request.get(`/api/teams/${teams[0].id}`)).status()).toBe(403);
});
Then("my account stays active", async ({ page }) => expect((await page.request.get("/api/me")).status()).toBe(200));
Then("my calendar data is available when I create a new team", async ({ page }) => {
  await page.getByLabel("Teamnaam").fill("Nieuw team");
  await page.getByRole("button", { name: "Team aanmaken" }).click();
  await expect(page.getByRole("heading", { name: "Nieuw team", exact: true })).toBeVisible();
  const teamId = new URL(page.url()).searchParams.get("team");
  const current = await member(page.request, { id: teamId });
  expect(current.workingDays).toEqual([1, 3]);
  expect(current.dayOverrides["2026-06-08"]).toBe("study");
  expect(current.holidays).toEqual(expect.arrayContaining([expect.objectContaining({ startDate: "2026-06-09" })]));
});
Then("the other member can invite me again", async ({ baseURL }) => {
  invitationURL = await invite(otherContext.request, teams[0], user.email, baseURL);
});
Then("I can rejoin with my existing account and recover my calendar data", async ({ page }) => {
  await page.goto(invitationURL);
  await page.getByRole("button", { name: "Uitnodiging accepteren" }).click();
  const current = await member(page.request, teams[0]);
  expect(current.dayOverrides["2026-06-08"]).toBe("study");
  expect(current.workingDays).toEqual([1, 3]);
  expect(current.holidays).toEqual(expect.arrayContaining([expect.objectContaining({ startDate: "2026-06-09" })]));
});
Then("I can rejoin the second team and recover its independent calendar data", async ({ page, baseURL }) => {
  const link = await invite(otherContext.request, teams[1], user.email, baseURL);
  await page.goto(link);
  await page.getByRole("button", { name: "Uitnodiging accepteren" }).click();
  await expect(page.getByRole("heading", { name: "Support", exact: true })).toBeVisible();
  expect((await member(page.request, teams[1])).dayOverrides["2026-06-08"]).toBe("study");
  expect((await member(page.request, teams[0])).dayOverrides["2026-06-08"]).toBeUndefined();
  await page.goto(`/profile?team=${teams[1].id}`);
  await expect(page.getByLabel("Kalendergegevens voor dit team")).toHaveValue("individual");
});
Then("the invitation is rejected without adding that account", async () => {
  expect((await otherContext.request.get(`/api/teams/${teams[1].id}`)).status()).toBe(200);
  expect((await (await otherContext.request.get("/api/me")).json()).teams).toHaveLength(2);
});
Then("the intended account can still accept it", async ({ page }) => {
  await accept(page.request, invitationURL);
  expect((await (await page.request.get("/api/me")).json()).teams).toHaveLength(2);
});
Then("I belong to the invited team", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Support", exact: true })).toBeVisible();
  expect((await member(page.request, teams[1])).name).toBe("Sam");
});
Then("the team and its events no longer exist", async ({ page }) =>
  expect((await page.request.get(`/api/teams/${teams[0].id}`)).status()).toBe(404));
Then("the second team no longer exists", async () =>
  expect((await otherContext.request.get(`/api/teams/${teams[1].id}`)).status()).toBe(404));
Then("my account and all sessions are deleted", async ({ page }) => {
  expect((await page.request.get("/api/me")).status()).toBe(401);
  expect((await secondContext.request.get("/api/me")).status()).toBe(401);
  expect((await secondContext.request.post("/api/login", { data: user })).status()).toBe(401);
});
Then("the other member still has access to the first team", async () =>
  expect((await otherContext.request.get(`/api/teams/${teams[0].id}`)).status()).toBe(200));
Then("the deletion is rejected and I remain a member", async ({ page }) => {
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await member(page.request, teams[0])).toBeTruthy();
});
Then("both teams show the same personal calendar data", async ({ page }) => {
  for (const team of teams) {
    const current = await member(page.request, team);
    expect(current.dayOverrides["2026-06-08"]).toBe("study");
    expect(current.workingDays).toEqual([1, 3]);
    expect(current.holidays).toEqual(expect.arrayContaining([expect.objectContaining({ startDate: "2026-06-09" })]));
  }
});
Then("I can switch between both teams", async ({ page }) => {
  await page.getByLabel("Team kiezen").selectOption(teams[0].id);
  await expect(page.getByRole("heading", { name: "Product", exact: true })).toBeVisible();
  await page.getByLabel("Team kiezen").selectOption(teams[1].id);
  await expect(page.getByRole("heading", { name: "Support", exact: true })).toBeVisible();
});
Then("the second team shows that calendar change", async ({ page }) =>
  expect((await member(page.request, teams[1])).dayOverrides["2026-06-08"]).toBe("study"));
Then("both teams show the updated display name", async ({ page }) => {
  for (const team of teams) expect((await member(page.request, team, "Samuel")).name).toBe("Samuel");
});
Then("the first team's calendar data remains unchanged", async ({ page }) =>
  expect((await member(page.request, teams[0])).dayOverrides["2026-06-08"]).toBeUndefined());
Then("both teams show the second team's calendar data", async ({ page }) => {
  for (const team of teams) expect((await member(page.request, team)).dayOverrides["2026-06-08"]).toBe("study");
});
Then("both teams keep their different calendar data", async ({ page }) => {
  expect((await member(page.request, teams[0])).dayOverrides["2026-06-08"]).toBe("leave");
  expect((await member(page.request, teams[1])).dayOverrides["2026-06-08"]).toBe("study");
});
Then("both sharing requests are rejected", async () =>
  expect(sharingResponses.map((response) => response.status())).toEqual([400, 400]));
Then("my membership and account remain unchanged", async ({ page }) => {
  expect((await page.request.get("/api/me")).status()).toBe(200);
  expect(await member(page.request, teams[0])).toBeTruthy();
});
Then("both requests are rejected and my data remains unchanged", async ({ page }) => {
  expect(unconfirmedResponses.map((response) => response.status())).toEqual([400, 400]);
  expect((await page.request.get("/api/me")).status()).toBe(200);
  expect(await member(page.request, teams[0])).toBeTruthy();
});
Then("the leave controls and confirmation are in English", async ({ page }) => {
  await page.getByRole("button", { name: "Leave team", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Leave team", exact: true });
  await expect(dialog.getByLabel("Also delete my account")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();
});
Then("the leave confirmation action is in English", async ({ page }) => {
  await expect(page.getByRole("dialog", { name: "Leave team" })
    .getByRole("button", { name: "Leave permanently" })).toBeVisible();
});
Then("the team selector and leave confirmation fit the screen", async ({ page }) => {
  await expect(page.getByLabel("Team kiezen")).toBeVisible();
  const createButton = page.getByRole("button", { name: "Nieuw team aanmaken", exact: true });
  await expect(createButton).toBeVisible();
  const buttonBox = await createButton.boundingBox();
  expect(buttonBox.x).toBeGreaterThanOrEqual(0);
  expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(page.viewportSize().width);
  const dialog = await leaveDialog(page);
  const box = await dialog.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
After(async () => {
  if (otherContext) await otherContext.close();
  if (secondContext) await secondContext.close();
  otherContext = undefined;
  secondContext = undefined;
});
