import { defineConfig } from "@playwright/test";
import { defineBddConfig } from "playwright-bdd";

const port = process.env.PLAYWRIGHT_PORT ?? "4174";
const baseURL = `http://127.0.0.1:${port}`;
const mailPort = String(Number(port) + 2);
const testDir = defineBddConfig({
  features: "tests/e2e/features/**/*.feature",
  steps: "tests/e2e/steps/**/*.js",
});

export default defineConfig({
  testDir,
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL,
    headless: true,
    locale: "nl-NL",
  },
  webServer: [{
    command: "node tests/e2e/mail-server.js",
    url: `http://127.0.0.1:${mailPort}`,
    reuseExistingServer: false,
    env: { TEST_MAIL_PORT: mailPort },
  }, {
    command: "npm start",
    url: baseURL,
    reuseExistingServer: false,
    env: {
      NODE_ENV: "test",
      PORT: port,
      APP_BASE_URL: baseURL,
      PLANNER_DATA_PATH: `.data/e2e-${port}.json`,
      DATABASE_PATH: `.data/e2e-${port}.db`,
      TURSO_DATABASE_URL: "",
      TURSO_AUTH_TOKEN: "",
      ALLOW_REGISTRATION: "true",
      BOOTSTRAP_EMAIL: "",
      RESEND_API_KEY: "test-only-mail-key",
      RESEND_API_URL: `http://127.0.0.1:${mailPort}`,
      INVITATION_FROM: "vakantieplanner@rath-daad.nl",
    },
  }, {
    command: "npm start",
    url: `http://127.0.0.1:${Number(port) + 1}`,
    reuseExistingServer: false,
    env: {
      NODE_ENV: "test",
      PORT: String(Number(port) + 1),
      APP_BASE_URL: `http://127.0.0.1:${Number(port) + 1}`,
      PLANNER_DATA_PATH: `.data/e2e-${port}.json`,
      DATABASE_PATH: `.data/e2e-${port}.db`,
      TURSO_DATABASE_URL: "",
      TURSO_AUTH_TOKEN: "",
      ALLOW_REGISTRATION: "false",
      BOOTSTRAP_EMAIL: "bootstrap@example.test",
      RESEND_API_KEY: "test-only-mail-key",
      RESEND_API_URL: `http://127.0.0.1:${mailPort}`,
      INVITATION_FROM: "vakantieplanner@rath-daad.nl",
    },
  }],
});
