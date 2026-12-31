import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const { Given, When, Then } = createBdd();
let registrationAccount;
let registrationResponse;
let invitedTeam;

function closedURL(baseURL) {
  const url = new URL(baseURL);
  url.port = String(Number(url.port) + 1);
  return url.origin;
}

function newAccount() {
  return { username: `u-${randomUUID()}`, email: `${randomUUID()}@example.test`,
    name: "Sam", password: "A-test-password-2026!" };
}

Given("I open the planner with public registration disabled", async ({ page, baseURL }) => {
  await page.goto(closedURL(baseURL));
  await expect(page.getByRole("heading", { name: "Inloggen", exact: true })).toBeVisible();
});

Given("I open the planner with public registration enabled", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Inloggen", exact: true })).toBeVisible();
});

Then("sign-in is available without public account creation", async ({ page, request, baseURL }) => {
  await expect(page.getByRole("button", { name: "Inloggen", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Account aanmaken", exact: true })).toBeHidden();
  await expect(page.getByLabel("E-mailadres", { exact: true })).toBeHidden();
  const response = await request.get(`${closedURL(baseURL)}/api/config`);
  expect(await response.json()).toEqual({ allowRegistration: false });
});

When("I submit public registration directly", async ({ request, baseURL }) => {
  registrationAccount = newAccount();
  registrationResponse = await request.post(`${closedURL(baseURL)}/api/register`, { data: registrationAccount });
});

When("I submit registration with an invalid invitation", async ({ request, baseURL }) => {
  registrationAccount = newAccount();
  registrationResponse = await request.post(`${closedURL(baseURL)}/api/register`,
    { data: { ...registrationAccount, invite: "0".repeat(64) } });
});

Then("registration is forbidden and the account cannot sign in", async ({ request, baseURL }) => {
  expect(registrationResponse.status()).toBe(403);
  expect((await registrationResponse.json()).error).toContain("uitgeschakeld");
  const login = await request.post(`${closedURL(baseURL)}/api/login`, { data: registrationAccount });
  expect(login.status()).toBe(401);
});

Then("the invitation is rejected and the account cannot sign in", async ({ request, baseURL }) => {
  expect(registrationResponse.status()).toBe(410);
  const login = await request.post(`${closedURL(baseURL)}/api/login`, { data: registrationAccount });
  expect(login.status()).toBe(401);
});

When("I choose public account creation", async ({ page }) => {
  await page.getByRole("button", { name: "Account aanmaken", exact: true }).click();
});

Then("the registration form is available", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Account aanmaken", exact: true })).toBeVisible();
  await expect(page.getByLabel("E-mailadres", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Naam", { exact: true })).toBeVisible();
});

Given("an existing account is ready in the closed-registration planner", async ({ page, request, baseURL }) => {
  registrationAccount = newAccount();
  const response = await request.post("/api/register", { data: registrationAccount });
  expect(response.status()).toBe(201);
  await page.goto(closedURL(baseURL));
  await expect(page.getByRole("heading", { name: "Inloggen", exact: true })).toBeVisible();
});

When("I sign in to the closed-registration planner", async ({ page }) => {
  await page.getByLabel("Gebruikersnaam", { exact: true }).fill(registrationAccount.username);
  await page.getByLabel("Wachtwoord", { exact: true }).fill(registrationAccount.password);
  await page.getByRole("button", { name: "Inloggen", exact: true }).click();
});

Then("I can create a team with my existing account", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Maak je team aan", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Team aanmaken", exact: true })).toBeVisible();
});

Given("I have a valid invitation for the closed-registration planner", async ({ page, request, baseURL }) => {
  const owner = newAccount();
  expect((await request.post("/api/register", { data: owner })).status()).toBe(201);
  const team = await request.post("/api/teams", { data: { name: "Invitation team" } });
  expect(team.status()).toBe(201);
  invitedTeam = await team.json();
  registrationAccount = newAccount();
  const invitation = await request.post(`/api/teams/${invitedTeam.id}/invitations`,
    { data: { email: registrationAccount.email } });
  expect(invitation.status()).toBe(201);
  const messages = await (await request.get(`http://127.0.0.1:${Number(new URL(baseURL).port) + 2}/messages`)).json();
  const email = messages.find((message) => message.to.includes(registrationAccount.email));
  expect(email).toBeDefined();
  const link = new URL(email.text.match(/http:\/\/[^\s]+/)[0]);
  await page.goto(`${closedURL(baseURL)}/${link.search}`);
  await expect(page.getByRole("heading", { name: "Account aanmaken", exact: true })).toBeVisible();
  await expect(page.getByLabel("E-mailadres", { exact: true })).toHaveValue(registrationAccount.email);
  await expect(page.getByLabel("E-mailadres", { exact: true })).toHaveAttribute("readonly", "");
});

When("I register from that invitation", async ({ page }) => {
  await page.getByLabel("Gebruikersnaam", { exact: true }).fill(registrationAccount.username);
  await page.getByLabel("Wachtwoord", { exact: true }).fill(registrationAccount.password);
  await page.getByLabel("Naam", { exact: true }).fill(registrationAccount.name);
  await page.getByRole("button", { name: "Registreren", exact: true }).click();
});

Then("my invited account belongs to the invited team", async ({ page, baseURL }) => {
  await expect(page.getByRole("heading", { name: invitedTeam.name, exact: true })).toBeVisible();
  const me = await (await page.request.get(`${closedURL(baseURL)}/api/me`)).json();
  expect(me.user.email).toBe(registrationAccount.email);
  expect(me.teams).toEqual([{ id: invitedTeam.id, name: invitedTeam.name }]);
});
