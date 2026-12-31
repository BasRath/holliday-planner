import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";
import { randomUUID, createHash } from "node:crypto";
import { createDatabase } from "../../../database.js";

const { Given, When, Then } = createBdd();
const newPassword = "A-replacement-password-2026!";
let recoveryAccount;
let recoveryCookie;
let recoveryOrigin;
let resetLink;
let responses;
let unknownEmail;

async function createRecoveryAccount(request, email = `${randomUUID()}@example.test`) {
  recoveryAccount = { username: `u-${randomUUID()}`, email, name: "Sam", password: "An-original-password-2026!" };
  const response = await request.post("/api/register", { data: recoveryAccount });
  expect(response.status()).toBe(201);
  recoveryCookie = response.headers()["set-cookie"].split(";")[0];
}

async function recoveryEmail(request, baseURL) {
  const messages = await (await request.get(`http://127.0.0.1:${Number(new URL(baseURL).port) + 2}/messages`)).json();
  const message = messages.find((item) => item.to.includes(recoveryAccount.email) && item.subject === "Herstel je wachtwoord");
  expect(message).toBeDefined();
  resetLink = message.text.match(/http:\/\/[^\s]+/)[0];
  return message;
}

async function openRecovery(page, origin) {
  recoveryOrigin = origin;
  await page.goto(origin);
  await page.getByRole("button", { name: "Wachtwoord vergeten?", exact: true }).click();
  await page.getByLabel("E-mailadres voor wachtwoordherstel").fill(recoveryAccount.email);
}

async function prepareLink(page, request, baseURL) {
  recoveryOrigin = baseURL;
  await createRecoveryAccount(request);
  expect((await request.post("/api/forgot-password", { data: { email: recoveryAccount.email } })).status()).toBe(200);
  await recoveryEmail(request, baseURL);
}

Given("I have a registered recovery account", async ({ page, request, baseURL }) => {
  await createRecoveryAccount(request);
  await openRecovery(page, baseURL);
});

Given("my recovery account has a failing email destination", async ({ page, request, baseURL }) => {
  await createRecoveryAccount(request, `fail-${randomUUID()}@example.test`);
  await openRecovery(page, baseURL);
});

Given("my recovery account uses the closed-registration planner", async ({ page, request, baseURL }) => {
  await createRecoveryAccount(request);
  const url = new URL(baseURL);
  url.port = String(Number(url.port) + 1);
  await openRecovery(page, url.origin);
});

Given("I have a valid password reset link", async ({ page, request, baseURL }) => {
  await prepareLink(page, request, baseURL);
  await page.goto(resetLink);
});

Given("I have a used password reset link", async ({ page, request, baseURL }) => {
  await prepareLink(page, request, baseURL);
  const response = await request.post("/api/password-reset",
    { data: { token: new URL(resetLink).searchParams.get("reset"), password: newPassword } });
  expect(response.status()).toBe(200);
  await page.goto(resetLink);
});

Given("I have an expired password reset link", async ({ page, request, baseURL }) => {
  await prepareLink(page, request, baseURL);
  const port = new URL(baseURL).port;
  const database = await createDatabase({ DATABASE_PATH: `.data/e2e-${port}.db`, PLANNER_DATA_PATH: `.data/e2e-${port}.json` });
  try {
    const hash = createHash("sha256").update(new URL(resetLink).searchParams.get("reset")).digest("hex");
    await database.execute("UPDATE password_resets SET expires = ? WHERE hash = ?", [Date.now() - 1, hash]);
  } finally {
    database.close();
  }
  await page.goto(resetLink);
});

Given("I open an invalid password reset link", async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/?reset=${"0".repeat(64)}`);
});

When("I request a password reset email", async ({ page }) => {
  await page.getByRole("button", { name: "Herstellink versturen", exact: true }).click();
});

Then("the email contains my username and a password reset link", async ({ page, request, baseURL }) => {
  await expect(page.getByRole("status")).toContainText("Als dit e-mailadres bij een account hoort");
  const email = await recoveryEmail(request, baseURL);
  expect(email.text).toContain(recoveryAccount.username);
  expect(email.text).not.toContain(recoveryAccount.password);
  expect(new URL(resetLink).origin).toBe(new URL(recoveryOrigin).origin);
  expect(new URL(resetLink).searchParams.get("reset")).toMatch(/^[a-f0-9]{64}$/);
});

Then("the planner shows a non-identifying recovery confirmation", async ({ page }) => {
  await expect(page.getByRole("status")).toHaveText("Als dit e-mailadres bij een account hoort, ontvang je een e-mail met een herstellink.");
});

When("I set and confirm a new password", async ({ page }) => {
  await page.getByLabel("Nieuw wachtwoord", { exact: true }).fill(newPassword);
  await page.getByLabel("Bevestig nieuw wachtwoord", { exact: true }).fill(newPassword);
  await page.getByRole("button", { name: "Wachtwoord wijzigen", exact: true }).click();
});

When("I reload the password reset form", async ({ page }) => {
  await page.reload();
  await expect(page.getByRole("heading", { name: "Wachtwoord herstellen", exact: true })).toBeVisible();
});

When("I submit different password confirmations", async ({ page }) => {
  await page.getByLabel("Nieuw wachtwoord", { exact: true }).fill(newPassword);
  await page.getByLabel("Bevestig nieuw wachtwoord", { exact: true }).fill("A-different-password-2026!");
  await page.getByRole("button", { name: "Wachtwoord wijzigen", exact: true }).click();
});

Then("I can sign in only with the new password", async ({ page, request }) => {
  await expect(page.getByRole("heading", { name: "Inloggen", exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Je wachtwoord is gewijzigd");
  expect(new URL(page.url()).searchParams.has("reset")).toBe(false);
  expect((await request.post("/api/login", { data: recoveryAccount })).status()).toBe(401);
  expect((await request.post("/api/login", { data: { username: recoveryAccount.username, password: newPassword } })).status()).toBe(200);
});

Then("my previous session is signed out", async ({ request }) => {
  expect((await request.get("/api/me", { headers: { cookie: recoveryCookie } })).status()).toBe(401);
});

Then("the planner rejects the unavailable reset link", async ({ page }) => {
  await expect(page.getByRole("alert")).toContainText("Deze herstellink is ongeldig, verlopen of al gebruikt.");
  await expect(page.getByRole("heading", { name: "Wachtwoord herstellen", exact: true })).toBeVisible();
});

Then("the planner explains the mismatch without consuming the link", async ({ page, request }) => {
  await expect(page.getByRole("alert")).toHaveText("De wachtwoorden komen niet overeen.");
  expect((await request.post("/api/password-reset",
    { data: { token: new URL(resetLink).searchParams.get("reset"), password: newPassword } })).status()).toBe(200);
});

Then("the planner reports delivery failure and keeps my email input", async ({ page }) => {
  await expect(page.getByRole("alert")).toContainText("kon niet per e-mail worden verstuurd");
  await expect(page.getByLabel("E-mailadres voor wachtwoordherstel")).toHaveValue(recoveryAccount.email);
  await expect(page.getByRole("status", { includeHidden: true })).toBeEmpty();
});

When("I request recovery for registered and unknown email addresses", async ({ request }) => {
  unknownEmail = `${randomUUID()}@example.test`;
  responses = [];
  for (const email of [recoveryAccount.email, unknownEmail]) {
    const response = await request.post("/api/forgot-password", { data: { email } });
    responses.push({ status: response.status(), body: await response.json() });
  }
});

Then("both responses are identical and only the registered address receives email", async ({ request, baseURL }) => {
  expect(responses[0].status).toBe(200);
  expect(responses[1]).toEqual(responses[0]);
  const messages = await (await request.get(`http://127.0.0.1:${Number(new URL(baseURL).port) + 2}/messages`)).json();
  expect(messages.filter((item) => item.to.includes(recoveryAccount.email))).toHaveLength(1);
  expect(messages.filter((item) => item.to.includes(unknownEmail))).toHaveLength(0);
});

Then("public account creation remains hidden", async ({ page }) => {
  const config = await (await page.request.get(new URL("/api/config", page.url()).href)).json();
  expect(config.allowRegistration).toBe(false);
  await expect(page.getByRole("button", { name: "Account aanmaken", exact: true })).toBeHidden();
});
