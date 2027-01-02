import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { browserLanguage, translate, translateError } from "../public/i18n.js";
import { createDatabase, memberInsert, newMember } from "../database.js";
import { createAccounts } from "../accounts.js";

test("Dutch browser variants use Dutch and all unsupported primary languages fall back to English", () => {
  assert.equal(browserLanguage(["nl-BE", "en-US"]), "nl");
  assert.equal(browserLanguage(["en-GB", "nl-NL"]), "en");
  assert.equal(browserLanguage(["fr-FR", "nl-NL"]), "en");
  assert.equal(browserLanguage([]), "en");
  assert.equal(translate("Let op: je wijzigt de dagindeling van {name}. Overleg deze wijziging met je teamlid.",
    "en", { name: "Sam" }), "Warning: you are changing Sam's day. Discuss this change with your teammate.");
  assert.equal(translateError("Teamnaam moet tussen 1 en 80 tekens bevatten.", "en"),
    "Team name must contain between 1 and 80 characters.");
});

test("account language persists, preserves other profile data and rejects unsupported preferences atomically", async () => {
  const directory = mkdtempSync(join(tmpdir(), "planner-language-"));
  const env = { DATABASE_PATH: join(directory, "planner.db"), PLANNER_DATA_PATH: join(directory, "absent.json") };
  let database;
  try {
    database = await createDatabase(env);
    let accounts = createAccounts(database, "https://planner.example");
    const credentials = { username: "sam", email: "sam@example.test", name: "Sam", password: "A-test-password-2026!" };
    const { user } = await accounts.register(credentials);
    assert.equal(accounts.publicUser(user).language, null);
    const member = newMember(user);
    await database.batch([
      { sql: "INSERT INTO teams(id, name) VALUES (?, ?)", args: ["team", "Product"] },
      memberInsert("team", member),
    ]);
    await accounts.updateName(user, "Samuel", "en");
    database.close();
    database = await createDatabase(env);
    accounts = createAccounts(database, "https://planner.example");
    const current = await accounts.login(credentials, "test");
    assert.equal(current.language, "en");
    assert.equal(current.name, "Samuel");
    await accounts.updateName(current, "Samuel");
    await assert.rejects(accounts.updateName(current, "Wrong name", "fr"), (error) => error.status === 400);
    assert.equal((await accounts.login(credentials, "test")).language, "en");
    assert.equal((await database.getTeam("team")).members[0].name, "Samuel");
    assert.deepEqual((await database.getTeam("team")).members[0].workingDays, member.workingDays);
    await accounts.updateName(current, "Samuel", null);
    assert.equal((await accounts.login(credentials, "test")).language, null);
    await database.execute("ALTER TABLE users DROP COLUMN language");
    await database.execute("DELETE FROM schema_migrations WHERE version = 3");
    database.close();
    database = await createDatabase(env);
    const upgraded = await createAccounts(database, "https://planner.example").login(credentials, "test");
    assert.equal(upgraded.language, null);
    assert.equal(upgraded.name, "Samuel");
    assert.deepEqual((await database.getTeam("team")).members[0].workingDays, member.workingDays);
  } finally {
    database?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("school region migrates existing accounts and remains account scoped", async () => {
  const directory = mkdtempSync(join(tmpdir(), "planner-school-region-"));
  const env = { DATABASE_PATH: join(directory, "planner.db"), PLANNER_DATA_PATH: join(directory, "absent.json") };
  let database;
  try {
    database = await createDatabase(env);
    let accounts = createAccounts(database, "https://planner.example");
    const credentials = { username: "sam", email: "sam@example.test", name: "Sam", password: "A-test-password-2026!" };
    const { user } = await accounts.register(credentials);
    assert.equal(accounts.publicUser(user).schoolHolidayRegion, "all");
    await database.execute("ALTER TABLE users DROP COLUMN school_holiday_region");
    await database.execute("DELETE FROM schema_migrations WHERE version = 5");
    database.close();
    database = await createDatabase(env);
    accounts = createAccounts(database, "https://planner.example");
    let current = await accounts.login(credentials, "test");
    assert.equal(current.schoolHolidayRegion, "all");
    await accounts.updateName(current, "Samuel", "en", "north");
    current = await accounts.login(credentials, "test");
    assert.equal(current.schoolHolidayRegion, "north");
    await accounts.updateName(current, "Samuel", "nl");
    assert.equal((await accounts.login(credentials, "test")).schoolHolidayRegion, "north");
    await assert.rejects(accounts.updateName(current, "Changed", "nl", "invalid"), (error) => error.status === 400);
    const after = await accounts.login(credentials, "test");
    assert.equal(after.schoolHolidayRegion, "north");
    assert.equal(after.name, "Samuel");
  } finally {
    database?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
