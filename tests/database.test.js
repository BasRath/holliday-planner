import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase, databaseSettings, memberInsert, newMember } from "../database.js";

test("local legacy import persists complete records and runs only once", async () => {
  const directory = mkdtempSync(join(tmpdir(), "planner-database-"));
  const legacy = join(directory, "teams.json");
  const env = { DATABASE_PATH: join(directory, "planner.db"), PLANNER_DATA_PATH: legacy };
  const user = { id: "user", username: "sam", email: "sam@example.test", name: "Sam",
    salt: "salt", passwordHash: "hash" };
  const member = { id: "member", userId: user.id, email: user.email, name: user.name,
    workingDays: [1, 3], biweeklyWorkingDays: [2, 4], isBiweekly: true, scheduleAnchorDate: "2026-06-01",
    holidays: [{ id: "holiday", label: "Vakantie", startDate: "2026-06-08", endDate: "2026-06-10" }],
    dayOverrides: { "2026-06-09": { status: "study", period: "morning" }, "2026-06-11": "working" } };
  const team = { id: "team", name: "Product", authEnabled: true, members: [member],
    events: [{ id: "event", name: "Teamdag", date: "2026-06-12" }] };
  const accounts = { users: [user], sessions: [{ hash: "session", userId: "user", expires: 9999999999999 }],
    invitations: [{ hash: "invite", teamId: "team", email: "new@example.test", used: false, expires: 9999999999999 }] };
  writeFileSync(legacy, JSON.stringify([team]));
  writeFileSync(`${legacy}.accounts.json`, JSON.stringify(accounts));
  let database;
  try {
    database = await createDatabase(env);
    assert.equal(readFileSync(env.DATABASE_PATH).subarray(0, 16).toString(), "SQLite format 3\u0000");
    assert.deepEqual(await database.getTeam("team"), { ...team, events: [{ ...team.events[0], endDate: "2026-06-12" }] });
    assert.equal((await database.execute("SELECT password_hash FROM users WHERE id = ?", ["user"])).rows[0].password_hash, "hash");
    assert.equal((await database.execute("SELECT count(*) AS count FROM sessions")).rows[0].count, 1);
    assert.equal((await database.execute("SELECT count(*) AS count FROM invitations")).rows[0].count, 1);
    await database.setDay("member", "2026-06-12", "leave", "afternoon");
    database.close();
    database = await createDatabase(env);
    assert.deepEqual((await database.getTeam("team")).members[0].dayOverrides["2026-06-12"], { status: "leave", period: "afternoon" });
    assert.equal((await database.getTeam("team")).members.length, 1);
    assert.deepEqual(JSON.parse(readFileSync(legacy, "utf8")), [team]);
  } finally {
    database?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("independent connections see committed changes without overwriting other days", async () => {
  const directory = mkdtempSync(join(tmpdir(), "planner-connections-"));
  const env = { DATABASE_PATH: join(directory, "planner.db"), PLANNER_DATA_PATH: join(directory, "absent.json") };
  let first;
  let second;
  try {
    first = await createDatabase(env);
    const user = { id: "user", name: "Sam", email: "sam@example.test" };
    const member = newMember(user);
    await first.batch([
      { sql: "INSERT INTO users(id, username, email, name, salt, password_hash) VALUES (?, ?, ?, ?, ?, ?)",
        args: [user.id, "sam", user.email, user.name, "salt", "hash"] },
      { sql: "INSERT INTO teams(id, name) VALUES (?, ?)", args: ["team", "Product"] },
      memberInsert("team", member),
    ]);
    second = await createDatabase(env);
    await Promise.all([
      first.setDay(member.id, "2026-06-08", "leave", "full"),
      second.setDay(member.id, "2026-06-09", "study", "morning"),
    ]);
    const expected = { "2026-06-08": "leave", "2026-06-09": { status: "study", period: "morning" } };
    assert.deepEqual((await first.getTeam("team")).members[0].dayOverrides, expected);
    assert.deepEqual((await second.getTeam("team")).members[0].dayOverrides, expected);
  } finally {
    first?.close();
    second?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a failed legacy import rolls back instead of partially importing", async () => {
  const directory = mkdtempSync(join(tmpdir(), "planner-invalid-import-"));
  const legacy = join(directory, "teams.json");
  const env = { DATABASE_PATH: join(directory, "planner.db"), PLANNER_DATA_PATH: legacy };
  writeFileSync(legacy, JSON.stringify([{ id: "team", name: "Broken", authEnabled: true,
    members: [{ id: "member", userId: "missing-user", name: "Sam", email: "sam@example.test",
      workingDays: [1], holidays: [] }], events: [] }]));
  let database;
  try {
    await assert.rejects(createDatabase(env));
    writeFileSync(legacy, "[]");
    database = await createDatabase(env);
    assert.equal((await database.execute("SELECT count(*) AS count FROM teams")).rows[0].count, 0);
  } finally {
    database?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Turso configuration never enables legacy imports or a local fallback", () => {
  const settings = databaseSettings({ NODE_ENV: "production", TURSO_DATABASE_URL: "libsql://example.turso.io",
    TURSO_AUTH_TOKEN: "test-token", PLANNER_DATA_PATH: "/must-not-import/teams.json" });
  assert.equal(settings.local, false);
  assert.equal(settings.url, "libsql://example.turso.io");
  assert.throws(() => databaseSettings({ NODE_ENV: "production" }), /TURSO_DATABASE_URL/);
  assert.throws(() => databaseSettings({ TURSO_DATABASE_URL: "libsql://example.turso.io" }), /TURSO_AUTH_TOKEN/);
  assert.throws(() => databaseSettings({ TURSO_DATABASE_URL: "file:production.db", TURSO_AUTH_TOKEN: "test-token" }), /Turso/);
});
