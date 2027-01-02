import { createClient } from "@libsql/client";
import { randomUUID, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, chmodSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const databaseQueues = new Map();

export function databaseSettings(env = process.env) {
  if (env.TURSO_DATABASE_URL) {
    const url = new URL(env.TURSO_DATABASE_URL);
    if (!["libsql:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) {
      throw new Error("Turso vereist een geldige libsql:// of https:// database-URL.");
    }
    if (!env.TURSO_AUTH_TOKEN) throw new Error("Stel TURSO_AUTH_TOKEN in voor de Turso-database.");
    return { local: false, url: url.href, authToken: env.TURSO_AUTH_TOKEN };
  }
  if (env.NODE_ENV === "production") throw new Error("Stel TURSO_DATABASE_URL en TURSO_AUTH_TOKEN in voor productie.");
  if (env.TURSO_AUTH_TOKEN) throw new Error("Stel ook TURSO_DATABASE_URL in bij TURSO_AUTH_TOKEN.");
  const path = resolve(env.DATABASE_PATH ?? ".data/planner.db");
  return { local: true, path, url: pathToFileURL(path).href };
}

const schema = [
  `CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL, salt TEXT NOT NULL, password_hash TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS teams (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, auth_enabled INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id), email TEXT NOT NULL, name TEXT NOT NULL,
    working_days TEXT NOT NULL CHECK(json_valid(working_days)),
    biweekly_working_days TEXT NOT NULL CHECK(json_valid(biweekly_working_days)),
    is_biweekly INTEGER NOT NULL CHECK(is_biweekly IN (0, 1)), schedule_anchor_date TEXT,
    UNIQUE(team_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS holidays (
    id TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    label TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL CHECK(end_date >= start_date)
  )`,
  `CREATE TABLE IF NOT EXISTS day_overrides (
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, date TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('working', 'vacation', 'leave', 'study', 'part-time')),
    period TEXT NOT NULL CHECK(period IN ('full', 'morning', 'afternoon')),
    CHECK(period = 'full' OR status IN ('vacation', 'leave', 'study')), PRIMARY KEY(member_id, date)
  )`,
  `CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    name TEXT NOT NULL, date TEXT NOT NULL, end_date TEXT NOT NULL CHECK(end_date >= date)
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS invitations (
    hash TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    email TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL CHECK(used IN (0, 1))
  )`,
  `CREATE INDEX IF NOT EXISTS members_user ON members(user_id)`,
  `CREATE INDEX IF NOT EXISTS holidays_member ON holidays(member_id)`,
  `CREATE INDEX IF NOT EXISTS events_team ON events(team_id, date)`,
  `CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires)`,
  `CREATE INDEX IF NOT EXISTS invitations_team ON invitations(team_id)`,
];

export function newMember(user) {
  return { id: randomUUID(), userId: user.id, email: user.email, name: user.name,
    workingDays: [1, 2, 3, 4, 5], biweeklyWorkingDays: [1, 2, 3, 4, 5],
    isBiweekly: false, scheduleAnchorDate: null, holidays: [], dayOverrides: {} };
}

export function memberInsert(teamId, member) {
  return { sql: `INSERT INTO members
    (id, team_id, user_id, email, name, working_days, biweekly_working_days, is_biweekly, schedule_anchor_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  args: [member.id, teamId, member.userId ?? null, member.email, member.name,
    JSON.stringify(member.workingDays), JSON.stringify(member.biweeklyWorkingDays ?? member.workingDays),
    member.isBiweekly ? 1 : 0, member.scheduleAnchorDate ?? null] };
}

async function memberCalendar(transaction, memberId) {
  const member = (await transaction.execute({
    sql: `SELECT id, user_id AS userId, team_id AS teamId, calendar_scope AS scope,
      working_days AS workingDays, biweekly_working_days AS biweeklyWorkingDays,
      is_biweekly AS isBiweekly, schedule_anchor_date AS scheduleAnchorDate
      FROM members WHERE id = ?`, args: [memberId],
  })).rows[0];
  if (!member) throw new Error("Teamlid bestaat niet meer.");
  if (!member.userId) return null;
  const existing = (await transaction.execute({
    sql: "SELECT data FROM personal_calendars WHERE user_id = ? AND scope = ?",
    args: [member.userId, member.scope],
  })).rows[0];
  if (existing) return JSON.parse(existing.data);
  const holidays = (await transaction.execute({
    sql: `SELECT id, label, start_date AS startDate, end_date AS endDate FROM holidays WHERE member_id = ? ORDER BY rowid`,
    args: [member.id],
  })).rows.map((row) => ({ ...row }));
  const overrides = (await transaction.execute({
    sql: "SELECT date, status, period FROM day_overrides WHERE member_id = ?", args: [member.id],
  })).rows;
  const data = {
    workingDays: JSON.parse(member.workingDays), biweeklyWorkingDays: JSON.parse(member.biweeklyWorkingDays),
    isBiweekly: Boolean(member.isBiweekly), scheduleAnchorDate: member.scheduleAnchorDate,
    holidays, dayOverrides: Object.fromEntries(overrides.map(({ date, status, period }) =>
      [date, period === "full" ? status : { status, period }])),
  };
  await transaction.execute({
    sql: "INSERT INTO personal_calendars(user_id, scope, data) VALUES (?, ?, ?)",
    args: [member.userId, member.scope, JSON.stringify(data)],
  });
  return data;
}

export async function initializeMemberCalendar(transaction, member) {
  const existing = (await transaction.execute({
    sql: `SELECT p.scope FROM personal_calendars p JOIN members m ON m.user_id = p.user_id
      WHERE m.id = ? AND p.scope = 'team:' || m.team_id`,
    args: [member.id],
  })).rows[0];
  if (existing) {
    await transaction.execute({ sql: "UPDATE members SET calendar_scope = ? WHERE id = ?", args: [existing.scope, member.id] });
  }
  await memberCalendar(transaction, member.id);
}

export async function createDatabase(env = process.env) {
  const settings = databaseSettings(env);
  if (settings.local) mkdirSync(dirname(settings.path), { recursive: true, mode: 0o700 });
  const client = createClient({ url: settings.url, authToken: settings.authToken, concurrency: 1 });
  function serialize(operation) {
    const queue = databaseQueues.get(settings.url) ?? Promise.resolve();
    const result = queue.then(operation);
    const next = result.then(() => {}, () => {});
    databaseQueues.set(settings.url, next);
    next.then(() => {
      if (databaseQueues.get(settings.url) === next) databaseQueues.delete(settings.url);
    });
    return result;
  }
  const database = {
    local: settings.local,
    execute: (sql, args = []) => serialize(() => client.execute({ sql, args })),
    batch: (statements, mode = "write") => serialize(() => client.batch(statements, mode)),
    transaction: (operation) => serialize(async () => {
      const transaction = await client.transaction("write");
      try {
        const result = await operation(transaction);
        await transaction.commit();
        return result;
      } finally {
        transaction.close();
      }
    }),
    close: () => client.close(),
  };
  try {
    await database.execute("PRAGMA foreign_keys = ON");
    if (settings.local) {
      chmodSync(settings.path, 0o600);
      await database.execute("PRAGMA journal_mode = WAL");
      await database.execute("PRAGMA busy_timeout = 5000");
    }
    await database.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)");
    const applied = await database.execute("SELECT version FROM schema_migrations WHERE version = 1");
    if (!applied.rows.length) {
      await database.batch([...schema, "INSERT OR IGNORE INTO schema_migrations(version) VALUES (1)"]);
    }
    const passwordResetMigration = await database.execute("SELECT version FROM schema_migrations WHERE version = 2");
    if (!passwordResetMigration.rows.length) {
      await database.batch([
        `CREATE TABLE IF NOT EXISTS password_resets (
          hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
        )`,
        "CREATE INDEX IF NOT EXISTS password_resets_user ON password_resets(user_id)",
        "CREATE INDEX IF NOT EXISTS password_resets_expires ON password_resets(expires)",
        "INSERT OR IGNORE INTO schema_migrations(version) VALUES (2)",
      ]);
    }
    await database.transaction(async (transaction) => {
      const applied = await transaction.execute("SELECT version FROM schema_migrations WHERE version = 3");
      if (!applied.rows.length) {
        await transaction.execute("ALTER TABLE users ADD COLUMN language TEXT CHECK(language IN ('en', 'nl'))");
        await transaction.execute("INSERT INTO schema_migrations(version) VALUES (3)");
      }
    });
    if (settings.local) await importLegacy(database, resolve(env.PLANNER_DATA_PATH ?? ".data/teams.json"));
    await database.transaction(async (transaction) => {
      const applied = await transaction.execute("SELECT version FROM schema_migrations WHERE version = 4");
      if (applied.rows.length) return;
      await transaction.execute(`CREATE TABLE personal_calendars (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        scope TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)),
        PRIMARY KEY(user_id, scope)
      )`);
      await transaction.execute("ALTER TABLE members ADD COLUMN calendar_scope TEXT NOT NULL DEFAULT 'shared'");
      await transaction.execute(`UPDATE members SET calendar_scope = 'team:' || team_id
        WHERE user_id IS NOT NULL AND (SELECT COUNT(*) FROM members m2 WHERE m2.user_id = members.user_id) > 1`);
      const members = await transaction.execute("SELECT id FROM members WHERE user_id IS NOT NULL ORDER BY rowid");
      for (const member of members.rows) await memberCalendar(transaction, member.id);
      await transaction.execute("INSERT INTO schema_migrations(version) VALUES (4)");
    });
    await database.transaction(async (transaction) => {
      const applied = await transaction.execute("SELECT version FROM schema_migrations WHERE version = 5");
      if (applied.rows.length) return;
      await transaction.execute(`ALTER TABLE users ADD COLUMN school_holiday_region TEXT NOT NULL DEFAULT 'all'
        CHECK(school_holiday_region IN ('all', 'north', 'central', 'south'))`);
      await transaction.execute("INSERT INTO schema_migrations(version) VALUES (5)");
    });
  } catch (error) {
    database.close();
    throw error;
  }
  database.getTeam = async (id) => {
    const results = await database.batch([
      { sql: "SELECT id, name, auth_enabled AS authEnabled FROM teams WHERE id = ?", args: [id] },
      { sql: `SELECT id, user_id AS userId, email, name, working_days AS workingDays,
        biweekly_working_days AS biweeklyWorkingDays, is_biweekly AS isBiweekly,
        schedule_anchor_date AS scheduleAnchorDate FROM members WHERE team_id = ? ORDER BY rowid`, args: [id] },
      { sql: `SELECT h.id, h.member_id AS memberId, h.label, h.start_date AS startDate, h.end_date AS endDate
        FROM holidays h JOIN members m ON m.id = h.member_id WHERE m.team_id = ? ORDER BY h.rowid`, args: [id] },
      { sql: `SELECT d.member_id AS memberId, d.date, d.status, d.period
        FROM day_overrides d JOIN members m ON m.id = d.member_id WHERE m.team_id = ?`, args: [id] },
      { sql: "SELECT id, name, date, end_date AS endDate FROM events WHERE team_id = ? ORDER BY rowid", args: [id] },
      { sql: `SELECT m.id AS memberId, p.data FROM members m JOIN personal_calendars p
        ON p.user_id = m.user_id AND p.scope = m.calendar_scope WHERE m.team_id = ?`, args: [id] },
    ], "read");
    const team = results[0].rows[0];
    if (!team) return null;
    const members = results[1].rows.map((member) => ({
      ...member, workingDays: JSON.parse(member.workingDays), biweeklyWorkingDays: JSON.parse(member.biweeklyWorkingDays),
      isBiweekly: Boolean(member.isBiweekly), holidays: [], dayOverrides: {},
    }));
    const byId = new Map(members.map((member) => [member.id, member]));
    for (const { memberId, ...holiday } of results[2].rows) byId.get(memberId).holidays.push(holiday);
    for (const { memberId, date, status, period } of results[3].rows) {
      byId.get(memberId).dayOverrides[date] = period === "full" ? status : { status, period };
    }
    for (const { memberId, data } of results[5].rows) Object.assign(byId.get(memberId), JSON.parse(data));
    return { ...team, authEnabled: Boolean(team.authEnabled), members, events: results[4].rows.map((event) => ({ ...event })) };
  };
  database.listTeams = async (userId) => (await database.execute(
    "SELECT t.id, t.name FROM teams t JOIN members m ON m.team_id = t.id WHERE m.user_id = ? ORDER BY t.rowid", [userId],
  )).rows.map((team) => ({ ...team }));
  database.externalEvents = async (teamId, start, end) => (await database.execute(
    `SELECT target.id AS memberId, p.data AS calendar, e.date, e.end_date AS endDate
     FROM members target
     JOIN members source ON source.user_id = target.user_id AND source.team_id != target.team_id
     JOIN personal_calendars p ON p.user_id = source.user_id AND p.scope = source.calendar_scope
     JOIN events e ON e.team_id = source.team_id AND e.date <= ? AND e.end_date >= ?
     WHERE target.team_id = ?`,
    [end, start, teamId],
  )).rows.map((row) => ({ ...row, calendar: JSON.parse(row.calendar) }));
  database.updateCalendar = (memberId, update) => database.transaction(async (transaction) => {
    const data = await memberCalendar(transaction, memberId);
    if (!data) return false;
    await update(data);
    await transaction.execute({
      sql: `UPDATE personal_calendars SET data = ? WHERE (user_id, scope) =
        (SELECT user_id, calendar_scope FROM members WHERE id = ?)`,
      args: [JSON.stringify(data), memberId],
    });
    return true;
  });
  database.setDay = async (memberId, date, status, period) => {
    const updated = await database.updateCalendar(memberId, (data) => {
      if (status === "schedule") delete data.dayOverrides[date];
      else data.dayOverrides[date] = period === "full" ? status : { status, period };
    });
    if (!updated) {
      if (status === "schedule") await database.execute("DELETE FROM day_overrides WHERE member_id = ? AND date = ?", [memberId, date]);
      else await database.execute(`INSERT INTO day_overrides(member_id, date, status, period) VALUES (?, ?, ?, ?)
        ON CONFLICT(member_id, date) DO UPDATE SET status = excluded.status, period = excluded.period`,
      [memberId, date, status, period]);
    }
  };
  database.calendarSettings = async (userId, teamId) => {
    const row = (await database.execute("SELECT calendar_scope AS scope FROM members WHERE user_id = ? AND team_id = ?",
      [userId, teamId])).rows[0];
    return row?.scope === "shared" ? "shared" : "individual";
  };
  database.setCalendarSettings = (userId, teamId, mode, baseTeamId) => database.transaction(async (transaction) => {
    const execute = (sql, args = []) => transaction.execute({ sql, args });
    const current = (await execute("SELECT id, calendar_scope AS scope FROM members WHERE user_id = ? AND team_id = ?",
      [userId, teamId])).rows[0];
    if (!current) return false;
    const currentData = await memberCalendar(transaction, current.id);
    if (mode === "individual" && current.scope === "shared") {
      const scope = `team:${teamId}`;
      await execute(`INSERT INTO personal_calendars(user_id, scope, data) VALUES (?, ?, ?)
        ON CONFLICT(user_id, scope) DO UPDATE SET data = excluded.data`, [userId, scope, JSON.stringify(currentData)]);
      await execute("UPDATE members SET calendar_scope = ? WHERE id = ?", [scope, current.id]);
    } else if (mode === "shared" && current.scope !== "shared") {
      const base = (await execute("SELECT id FROM members WHERE user_id = ? AND team_id = ?", [userId, baseTeamId])).rows[0];
      if (!base) return false;
      const data = await memberCalendar(transaction, base.id);
      await execute(`INSERT INTO personal_calendars(user_id, scope, data) VALUES (?, 'shared', ?)
        ON CONFLICT(user_id, scope) DO UPDATE SET data = excluded.data`, [userId, JSON.stringify(data)]);
      await execute("UPDATE members SET calendar_scope = 'shared' WHERE id = ?", [current.id]);
      await execute("DELETE FROM personal_calendars WHERE user_id = ? AND scope = ?", [userId, current.scope]);
    }
    return true;
  });
  return database;
}

async function importLegacy(database, file) {
  await database.transaction(async (transaction) => {
    const marker = await transaction.execute("SELECT value FROM metadata WHERE key = 'legacy-import'");
    if (marker.rows.length) return;
    const populated = await transaction.execute("SELECT (SELECT count(*) FROM teams) + (SELECT count(*) FROM users) AS count");
    if (populated.rows[0].count) throw new Error("De lokale database bevat al gegevens; automatische JSON-import is geweigerd.");
    const teams = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
    const accountsFile = `${file}.accounts.json`;
    const accounts = existsSync(accountsFile) ? JSON.parse(readFileSync(accountsFile, "utf8"))
      : { users: [], sessions: [], invitations: [] };
    if (!Array.isArray(teams) || !Array.isArray(accounts.users) || !Array.isArray(accounts.sessions) || !Array.isArray(accounts.invitations)) {
      throw new Error("De lokale JSON-gegevens hebben een ongeldig formaat.");
    }
    for (const user of accounts.users) {
      await transaction.execute({ sql: "INSERT INTO users(id, username, email, name, salt, password_hash) VALUES (?, ?, ?, ?, ?, ?)",
        args: [user.id, user.username, user.email, user.name, user.salt, user.passwordHash] });
    }
    for (const team of teams) {
      await transaction.execute({ sql: "INSERT INTO teams(id, name, auth_enabled) VALUES (?, ?, ?)",
        args: [team.id, team.name, team.authEnabled ? 1 : 0] });
      for (const member of team.members) {
        await transaction.execute(memberInsert(team.id, { ...member,
          email: member.email ?? `${randomBytes(6).toString("hex")}@rath-daad.nl` }));
        for (const holiday of member.holidays ?? []) {
          await transaction.execute({ sql: "INSERT INTO holidays(id, member_id, label, start_date, end_date) VALUES (?, ?, ?, ?, ?)",
            args: [holiday.id, member.id, holiday.label, holiday.startDate, holiday.endDate] });
        }
        for (const [date, override] of Object.entries(member.dayOverrides ?? {})) {
          const status = typeof override === "string" ? override : override.status;
          const period = typeof override === "string" ? "full" : override.period;
          await transaction.execute({ sql: "INSERT INTO day_overrides(member_id, date, status, period) VALUES (?, ?, ?, ?)",
            args: [member.id, date, status, period] });
        }
      }
      for (const event of team.events ?? []) {
        await transaction.execute({ sql: "INSERT INTO events(id, team_id, name, date, end_date) VALUES (?, ?, ?, ?, ?)",
          args: [event.id, team.id, event.name, event.date, event.endDate ?? event.date] });
      }
    }
    for (const session of accounts.sessions) {
      await transaction.execute({ sql: "INSERT INTO sessions(hash, user_id, expires) VALUES (?, ?, ?)",
        args: [session.hash, session.userId, session.expires] });
    }
    for (const invitation of accounts.invitations) {
      await transaction.execute({ sql: "INSERT INTO invitations(hash, team_id, email, expires, used) VALUES (?, ?, ?, ?, ?)",
        args: [invitation.hash, invitation.teamId, invitation.email, invitation.expires, invitation.used ? 1 : 0] });
    }
    await transaction.execute("INSERT INTO metadata(key, value) VALUES ('legacy-import', 'complete')");
  });
}
