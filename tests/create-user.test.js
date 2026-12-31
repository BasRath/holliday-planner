import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { PassThrough, Writable } from "node:stream";
import { createDatabase } from "../database.js";
import { createAccounts } from "../accounts.js";
import { provisionUser, readPassword } from "../create-user.js";

const remoteEnv = { NODE_ENV: "production", TURSO_DATABASE_URL: "libsql://example.turso.io",
  TURSO_AUTH_TOKEN: "test-only-token", ALLOW_REGISTRATION: "false", BOOTSTRAP_EMAIL: "sam@example.test" };
const credentials = { username: "sam", name: "Sam", password: "A-test-password-2026!" };

test("CLI provisioning uses configured email, persists hashed credentials and never resets an existing account", async () => {
  const directory = mkdtempSync(join(tmpdir(), "planner-provision-"));
  const localEnv = { DATABASE_PATH: join(directory, "planner.db"), PLANNER_DATA_PATH: join(directory, "absent.json") };
  const openDatabase = async (env) => {
    assert.equal(env.TURSO_DATABASE_URL, remoteEnv.TURSO_DATABASE_URL);
    return createDatabase(localEnv);
  };
  let database;
  try {
    const user = await provisionUser(remoteEnv, credentials, openDatabase);
    assert.equal(user.email, remoteEnv.BOOTSTRAP_EMAIL);
    assert.equal(user.username, credentials.username);
    assert.equal(user.passwordHash, undefined);
    database = await createDatabase(localEnv);
    const stored = (await database.execute("SELECT salt, password_hash FROM users WHERE id = ?", [user.id])).rows[0];
    assert.notEqual(stored.password_hash, credentials.password);
    assert.equal((await createAccounts(database, "https://planner.example").login(credentials, "test")).id, user.id);
    database.close();
    database = undefined;
    await assert.rejects(provisionUser(remoteEnv, { ...credentials, username: "different", password: "A-different-password!" },
      openDatabase), (error) => error.status === 409);
    database = await createDatabase(localEnv);
    assert.equal((await createAccounts(database, "https://planner.example").login(credentials, "test")).id, user.id);
    assert.equal((await database.execute("SELECT count(*) AS count FROM users")).rows[0].count, 1);
  } finally {
    database?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("provisioning refuses local SQLite, missing Turso credentials and missing email before opening a database", async () => {
  const openDatabase = () => { assert.fail("Invalid configuration must not open a database"); };
  await assert.rejects(provisionUser({ BOOTSTRAP_EMAIL: "sam@example.test" }, credentials, openDatabase), /Turso/);
  await assert.rejects(provisionUser({ ...remoteEnv, TURSO_AUTH_TOKEN: "" }, credentials, openDatabase), /TURSO_AUTH_TOKEN/);
  await assert.rejects(provisionUser({ ...remoteEnv, ALLOW_REGISTRATION: "true", BOOTSTRAP_EMAIL: "" },
    credentials, openDatabase), /BOOTSTRAP_EMAIL/);
});

test("password prompts conceal input and restore terminal mode", async () => {
  const input = new PassThrough();
  input.isTTY = true;
  const modes = [];
  input.setRawMode = (mode) => modes.push(mode);
  let displayed = "";
  const output = new Writable({ write(chunk, encoding, callback) { displayed += chunk.toString(); callback(); } });
  output.isTTY = true;
  try {
    const password = readPassword("Wachtwoord: ", input, output);
    input.write(`${credentials.password}\n`);
    assert.equal(await password, credentials.password);
    assert.equal(displayed, "Wachtwoord: \n");
    assert.equal(modes.at(-1), false);
    const cancelled = readPassword("Bevestig wachtwoord: ", input, output);
    input.write("\u0003");
    await assert.rejects(cancelled, /Afgebroken/);
    assert.equal(modes.at(-1), false);
    assert.ok(!displayed.includes(credentials.password));
  } finally {
    input.destroy();
    output.destroy();
  }
});

test("the CLI refuses piped passwords without contacting Turso or echoing credentials", () => {
  const result = spawnSync(process.execPath, ["create-user.js", "--username", "sam"], {
    cwd: new URL("../", import.meta.url), env: { ...process.env, ...remoteEnv, NODE_ENV: "test" },
    input: `${credentials.password}\n`, encoding: "utf8", timeout: 10_000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /interactieve terminal/);
  assert.ok(!`${result.stdout}${result.stderr}`.includes(credentials.password));
});
