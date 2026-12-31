import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createDatabase } from "../database.js";
import { createAccounts } from "../accounts.js";

const credentials = { username: "sam", email: "sam@example.test", name: "Sam", password: "An-original-password!" };
const replacement = "A-replacement-password!";
const hashToken = (token) => createHash("sha256").update(token).digest("hex");

async function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), "planner-password-reset-"));
  const previousKey = process.env.RESEND_API_KEY;
  const state = { env: { DATABASE_PATH: join(directory, "planner.db"), PLANNER_DATA_PATH: join(directory, "absent.json") },
    messages: [], mailFailure: false };
  t.after(() => {
    state.database?.close();
    rmSync(directory, { recursive: true, force: true });
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
  });
  process.env.RESEND_API_KEY = "test-only-key";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (state.networkFailure) throw new Error("Test email connection failure");
    if (state.mailFailure) return new Response("{}", { status: 503 });
    state.messages.push(JSON.parse(options.body));
    return new Response("{}", { status: 200 });
  });
  state.database = await createDatabase(state.env);
  state.accounts = createAccounts(state.database, "https://planner.example");
  state.user = (await state.accounts.register(credentials)).user;
  state.token = () => new URL(state.messages.at(-1).text.match(/https:\/\/\S+/)[0]).searchParams.get("reset");
  return state;
}

test("reset links persist as hashes, update credentials atomically and revoke every session and outstanding link", async (t) => {
  const state = await setup(t);
  const cookies = [];
  for (let index = 0; index < 2; index++) {
    await state.accounts.setSession({ setHeader(name, value) { cookies.push(value.split(";")[0]); } }, state.user);
  }
  await state.accounts.requestPasswordReset({ email: credentials.email }, "test");
  const first = state.token();
  await state.accounts.requestPasswordReset({ email: credentials.email }, "test");
  const second = state.token();
  const stored = (await state.database.execute("SELECT hash, expires FROM password_resets WHERE hash = ?", [hashToken(first)])).rows[0];
  assert.notEqual(stored.hash, first);
  assert.ok(stored.expires > Date.now() && stored.expires <= Date.now() + 30 * 60_000);
  assert.ok(!state.messages[0].text.includes(credentials.password));
  state.database.close();
  state.database = await createDatabase(state.env);
  state.accounts = createAccounts(state.database, "https://planner.example");
  await state.accounts.resetPassword({ token: first, password: replacement });
  for (const cookie of cookies) assert.equal(await state.accounts.sessionUser({ headers: { cookie } }), null);
  await assert.rejects(state.accounts.setSession({
    setHeader() { assert.fail("A stale login must not receive a session cookie"); },
  }, state.user), (error) => error.status === 401);
  await assert.rejects(state.accounts.login(credentials, "test"), (error) => error.status === 401);
  assert.equal((await state.accounts.login({ username: credentials.username, password: replacement }, "test")).id, state.user.id);
  for (const token of [first, second]) {
    await assert.rejects(state.accounts.resetPassword({ token, password: replacement }), (error) => error.status === 410);
  }
  const current = (await state.database.execute("SELECT salt, password_hash FROM users WHERE id = ?", [state.user.id])).rows[0];
  assert.notEqual(current.salt, state.user.salt);
  assert.notEqual(current.password_hash, replacement);
});

test("invalid passwords do not consume links and expired or malformed links cannot change credentials", async (t) => {
  const state = await setup(t);
  await state.accounts.requestPasswordReset({ email: credentials.email }, "test");
  const token = state.token();
  for (const password of ["short", "a".repeat(129)]) {
    await assert.rejects(state.accounts.resetPassword({ token, password }), (error) => error.status === 400);
  }
  assert.equal((await state.database.execute("SELECT count(*) AS count FROM password_resets")).rows[0].count, 1);
  await state.database.execute("UPDATE password_resets SET expires = ?", [Date.now() - 1]);
  for (const value of [token, "invalid", "0".repeat(64)]) {
    await assert.rejects(state.accounts.resetPassword({ token: value, password: replacement }), (error) => error.status === 410);
  }
  assert.equal((await state.accounts.login(credentials, "test")).id, state.user.id);
});

test("concurrent consumers of the same link cannot both change the password", async (t) => {
  const state = await setup(t);
  await state.accounts.requestPasswordReset({ email: credentials.email }, "test");
  const second = await createDatabase(state.env);
  try {
    const candidates = [replacement, "Another-replacement-password!"];
    const results = await Promise.allSettled([
      state.accounts.resetPassword({ token: state.token(), password: candidates[0] }),
      createAccounts(second, "https://planner.example").resetPassword({ token: state.token(), password: candidates[1] }),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.find((result) => result.status === "rejected").reason.status, 410);
    const winner = results.findIndex((result) => result.status === "fulfilled");
    assert.equal((await state.accounts.login({ username: credentials.username, password: candidates[winner] }, "test")).id, state.user.id);
  } finally {
    second.close();
  }
});

test("delivery failures leave no usable link and missing email configuration fails for known and unknown accounts", async (t) => {
  const state = await setup(t);
  state.mailFailure = true;
  await assert.rejects(state.accounts.requestPasswordReset({ email: credentials.email }, "test"), (error) => error.status === 502);
  assert.equal((await state.database.execute("SELECT count(*) AS count FROM password_resets")).rows[0].count, 0);
  state.mailFailure = false;
  state.networkFailure = true;
  await assert.rejects(state.accounts.requestPasswordReset({ email: credentials.email }, "test"), (error) => error.status === 502);
  assert.equal((await state.database.execute("SELECT count(*) AS count FROM password_resets")).rows[0].count, 0);
  delete process.env.RESEND_API_KEY;
  for (const email of [credentials.email, "unknown@example.test"]) {
    await assert.rejects(state.accounts.requestPasswordReset({ email }, "test"), (error) => error.status === 503);
  }
  assert.equal((await state.accounts.login(credentials, "test")).id, state.user.id);
});

test("recovery requests are rate limited by email and by address, including unknown accounts", async (t) => {
  const state = await setup(t);
  for (let index = 0; index < 3; index++) {
    await state.accounts.requestPasswordReset({ email: "unknown@example.test" }, "email-limit");
  }
  await assert.rejects(state.accounts.requestPasswordReset({ email: "unknown@example.test" }, "email-limit"),
    (error) => error.status === 429);
  for (let index = 0; index < 20; index++) {
    await state.accounts.requestPasswordReset({ email: `unknown-${index}@example.test` }, "address-limit");
  }
  await assert.rejects(state.accounts.requestPasswordReset({ email: "another@example.test" }, "address-limit"),
    (error) => error.status === 429);
  assert.equal(state.messages.length, 0);
});

test("version-one databases upgrade without changing existing accounts", async (t) => {
  const state = await setup(t);
  await state.database.execute("DROP TABLE password_resets");
  await state.database.execute("DELETE FROM schema_migrations WHERE version = 2");
  state.database.close();
  state.database = await createDatabase(state.env);
  state.accounts = createAccounts(state.database, "https://planner.example");
  assert.equal((await state.accounts.login(credentials, "test")).id, state.user.id);
  await state.accounts.requestPasswordReset({ email: credentials.email }, "test");
  assert.ok(state.token());
});
