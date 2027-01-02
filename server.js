import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createAccounts, HttpError, emailAddress } from "./accounts.js";
import { createDatabase, newMember, memberInsert, initializeMemberCalendar } from "./database.js";
import { loadEnvironment, registrationSettings } from "./configuration.js";
import { browserLanguage, translateError } from "./public/i18n.js";
import { availablePeriods, getPublicHolidays } from "./public/calendar.js";
import { createSchoolHolidayService } from "./school-holidays.js";

const root = dirname(fileURLToPath(import.meta.url));
loadEnvironment();
const registration = registrationSettings();
const port = Number(process.env.PORT ?? 4173);
const baseURL = process.env.APP_BASE_URL ?? `http://127.0.0.1:${port}`;
if (process.env.NODE_ENV === "production" && (!process.env.APP_BASE_URL || !baseURL.startsWith("https://"))) {
  throw new Error("Stel APP_BASE_URL in op de publieke HTTPS-URL voor productie.");
}
const database = await createDatabase();
const accounts = createAccounts(database, baseURL);
const schoolHolidays = createSchoolHolidayService();
if (database.local) {
  const setupTeams = await database.execute("SELECT id, name FROM teams WHERE auth_enabled = 0 OR id = ?",
    [process.env.PLANNER_SETUP_TEAM ?? null]);
  for (const team of setupTeams.rows) {
    console.log(`One-time setup link for ${team.name}: ${await accounts.bootstrap(team)}`);
  }
}

const RequestError = HttpError;

function requestError(message) {
  return new RequestError(message);
}

function sendJson(response, status, body) {
  if (body.error) body = { ...body, error: translateError(body.error, response.language) };
  if (body.message) body = { ...body, message: translateError(body.message, response.language) };
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function readJson(request) {
  return new Promise((resolveBody, rejectBody) => {
    let body = "";
    let tooLarge = false;
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      if (tooLarge) return;
      body += chunk;
      if (body.length > 1_000_000) {
        tooLarge = true;
        rejectBody(requestError("Het verzoek is te groot."));
        body = "";
      }
    });
    request.on("end", () => {
      if (tooLarge) return;
      try {
        const parsed = body ? JSON.parse(body) : {};
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          rejectBody(requestError("De inhoud van het verzoek moet een JSON-object zijn."));
          return;
        }
        resolveBody(parsed);
      } catch {
        rejectBody(requestError("De inhoud van het verzoek moet geldige JSON zijn."));
      }
    });
    request.on("error", rejectBody);
  });
}

function requiredText(value, label, maxLength = 80) {
  if (typeof value !== "string" || value.trim().length === 0 || value.trim().length > maxLength) {
    throw requestError(`${label} moet tussen 1 en ${maxLength} tekens bevatten.`);
  }
  return value.trim();
}

function validDate(value, label) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw requestError(`${label} moet een geldige datum zijn.`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) {
    throw requestError(`${label} moet een geldige datum zijn.`);
  }
  return value;
}

function validWorkingDays(value, label) {
  if (
    !Array.isArray(value) ||
    value.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
    new Set(value).size !== value.length
  ) {
    throw requestError(`${label} moeten unieke weekdagnummers van 0 tot en met 6 zijn.`);
  }
  return [...value].sort((left, right) => left - right);
}

async function handleApi(request, response, url) {
  const parts = url.pathname.split("/").filter(Boolean);
  if (request.method !== "GET") {
    if (request.headers.origin && request.headers.origin !== new URL(baseURL).origin) {
      throw new HttpError("De herkomst van dit verzoek is niet toegestaan.", 403);
    }
    if (!request.headers["content-type"]?.startsWith("application/json")) {
      throw new HttpError("Content-Type moet application/json zijn.", 415);
    }
  }
  if (request.method === "GET" && url.pathname === "/api/invitation") {
    const invitation = await accounts.invitationFor(url.searchParams.get("token"));
    sendJson(response, 200, { email: invitation.email, teamName: (await database.getTeam(invitation.teamId))?.name });
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/config") {
    sendJson(response, 200, { allowRegistration: registration.allowRegistration });
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/forgot-password") {
    await accounts.requestPasswordReset(await readJson(request), request.socket.remoteAddress);
    sendJson(response, 200, { message: "Als dit e-mailadres bij een account hoort, ontvang je een e-mail met een herstellink." });
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/password-reset") {
    await accounts.resetPassword(await readJson(request));
    sendJson(response, 200, {});
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/register") {
    const body = await readJson(request);
    if (!registration.allowRegistration && !body.invite) {
      throw new HttpError("Publieke accountregistratie is uitgeschakeld. Gebruik een geldige uitnodiging om een account aan te maken.", 403);
    }
    const { user, invitation } = await accounts.register(body);
    await accounts.setSession(response, user);
    sendJson(response, 201, { user: accounts.publicUser(user), teamId: invitation?.teamId });
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/login") {
    const user = await accounts.login(await readJson(request), request.socket.remoteAddress);
    await accounts.setSession(response, user);
    sendJson(response, 200, { user: accounts.publicUser(user) });
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/logout") {
    await accounts.logout(request, response);
    sendJson(response, 200, {});
    return;
  }
  const user = await accounts.sessionUser(request);
  if (user?.language) response.language = user.language;
  if (!user) throw new HttpError("Log in om de planner te gebruiken.", 401);
  if (request.method === "GET" && url.pathname === "/api/me") {
    sendJson(response, 200, { user: accounts.publicUser(user), teams: await database.listTeams(user.id) });
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/school-holidays") {
    const from = validDate(url.searchParams.get("from"), "Begindatum");
    const year = Number(from.slice(0, 4));
    if (year < 2 || year > 9998) throw new HttpError("Begindatum moet een geldige datum zijn.");
    try {
      sendJson(response, 200, await schoolHolidays.get(from));
    } catch (error) {
      console.error("School holiday source error:", error);
      throw new HttpError("Schoolvakanties konden niet worden geladen.", 503);
    }
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/invitations/accept") {
    const body = await readJson(request);
    const teamId = await accounts.acceptInvitation(body.token, user);
    sendJson(response, 200, { teamId });
    return;
  }
  if (request.method === "DELETE" && url.pathname === "/api/account") {
    const body = await readJson(request);
    if (body.confirm !== true) throw new HttpError("Bevestig dat je je account wilt verwijderen.", 400);
    const verified = await accounts.login({ username: user.username, password: body.password }, request.socket.remoteAddress);
    await database.transaction(async (transaction) => {
      const execute = (sql, args = []) => transaction.execute({ sql, args });
      const current = (await execute("SELECT password_hash AS passwordHash FROM users WHERE id = ?", [user.id])).rows[0];
      if (!current || current.passwordHash !== verified.passwordHash) {
        throw new HttpError("Je inloggegevens zijn gewijzigd. Log opnieuw in.", 401);
      }
      const teams = (await execute("SELECT team_id AS id FROM members WHERE user_id = ?", [user.id])).rows;
      await execute("DELETE FROM members WHERE user_id = ?", [user.id]);
      await execute("DELETE FROM invitations WHERE email = ? AND used = 0", [user.email]);
      await execute("DELETE FROM users WHERE id = ?", [user.id]);
      for (const team of teams) {
        await execute("DELETE FROM teams WHERE id = ? AND NOT EXISTS (SELECT 1 FROM members WHERE team_id = ?)",
          [team.id, team.id]);
      }
    });
    response.setHeader("set-cookie", "planner_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
    sendJson(response, 200, {});
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/teams") {
    const body = await readJson(request);
    const team = { id: randomUUID(), name: requiredText(body.name, "Teamnaam"), authEnabled: true, members: [newMember(user)], events: [] };
    await database.transaction(async (transaction) => {
      await transaction.execute({ sql: "INSERT INTO teams(id, name, auth_enabled) VALUES (?, ?, 1)", args: [team.id, team.name] });
      await transaction.execute(memberInsert(team.id, team.members[0]));
      await initializeMemberCalendar(transaction, team.members[0]);
    });
    sendJson(response, 201, team);
    return;
  }

  if (parts[0] !== "api" || parts[1] !== "teams" || !parts[2]) {
    sendJson(response, 404, { error: "API-eindpunt niet gevonden." });
    return;
  }

  const team = await database.getTeam(parts[2]);
  if (!team) {
    sendJson(response, 404, { error: "Team niet gevonden." });
    return;
  }
  const ownMember = team.members.find((member) => member.userId === user.id);
  if (!ownMember) throw new HttpError("Je bent geen lid van dit team.", 403);

  if (request.method === "DELETE" && parts.length === 4 && parts[3] === "membership") {
    const body = await readJson(request);
    if (body.confirm !== true) throw new HttpError("Bevestig dat je het team wilt verlaten.", 400);
    await database.transaction(async (transaction) => {
      const removed = await transaction.execute({
        sql: "DELETE FROM members WHERE team_id = ? AND user_id = ?", args: [team.id, user.id],
      });
      if (!removed.rowsAffected) throw new HttpError("Je bent geen lid van dit team.", 403);
      await transaction.execute({ sql: "DELETE FROM teams WHERE id = ? AND NOT EXISTS (SELECT 1 FROM members WHERE team_id = ?)",
        args: [team.id, team.id] });
    });
    sendJson(response, 200, {});
    return;
  }
  if (parts.length === 4 && parts[3] === "calendar-settings") {
    if (request.method === "GET") {
      sendJson(response, 200, { mode: await database.calendarSettings(user.id, team.id) });
      return;
    }
    if (request.method === "PATCH") {
      const body = await readJson(request);
      if (!["shared", "individual"].includes(body.mode)) throw new HttpError("Kies gedeelde of afzonderlijke kalendergegevens.");
      if (body.mode === "shared" && body.confirm !== true) throw new HttpError("Bevestig het delen van kalendergegevens.");
      if (!await database.setCalendarSettings(user.id, team.id, body.mode, body.baseTeamId)) {
        throw new HttpError("Kies een team waarvan je lid bent als basis.");
      }
      sendJson(response, 200, { mode: body.mode });
      return;
    }
  }
  if (request.method === "GET" && parts.length === 3) {
    sendJson(response, 200, team);
    return;
  }

  if (request.method === "GET" && parts.length === 4 && parts[3] === "external-events") {
    const start = validDate(url.searchParams.get("start"), "Begindatum evenement");
    const end = validDate(url.searchParams.get("end"), "Einddatum evenement");
    const startTime = Date.parse(`${start}T00:00:00Z`);
    const endTime = Date.parse(`${end}T00:00:00Z`);
    if (endTime < startTime || endTime - startTime >= 400 * 86_400_000) {
      throw new HttpError("Kies een geldige periode van maximaal 400 dagen.");
    }
    const sources = await database.externalEvents(team.id, start, end);
    const members = new Map(team.members.map((member) => [member.id, member]));
    const holidayYears = new Map();
    const days = new Map();
    for (const source of sources) {
      const first = Math.max(startTime, Date.parse(`${source.date}T00:00:00Z`));
      const last = Math.min(endTime, Date.parse(`${source.endDate}T00:00:00Z`));
      for (let time = first; time <= last; time += 86_400_000) {
        const date = new Date(time).toISOString().slice(0, 10);
        const year = Number(date.slice(0, 4));
        if (!holidayYears.has(year)) holidayYears.set(year, getPublicHolidays(year));
        const holidays = holidayYears.get(year);
        const available = availablePeriods(source.calendar, date, holidays) &
          availablePeriods(members.get(source.memberId), date, holidays);
        if (!available) continue;
        const key = `${source.memberId}:${date}`;
        const previous = days.get(key);
        days.set(key, { memberId: source.memberId, date, mask: available | (previous?.mask ?? 0) });
      }
    }
    sendJson(response, 200, { days: [...days.values()]
      .sort((left, right) => left.date.localeCompare(right.date) || left.memberId.localeCompare(right.memberId))
      .map(({ memberId, date, mask }) => ({ memberId, date, period: mask === 3 ? "full" : mask === 1 ? "morning" : "afternoon" })) });
    return;
  }

  if (request.method === "POST" && parts.length === 4 && parts[3] === "events") {
    const body = await readJson(request);
    const date = validDate(body.date, "Begindatum evenement");
    const endDate = body.endDate === undefined ? date : validDate(body.endDate, "Einddatum evenement");
    if (endDate < date) throw new HttpError("De einddatum van het evenement mag niet voor de begindatum liggen.");
    const event = { id: randomUUID(), name: requiredText(body.name, "Naam evenement"),
      date, endDate };
    await database.execute("INSERT INTO events(id, team_id, name, date, end_date) VALUES (?, ?, ?, ?, ?)",
      [event.id, team.id, event.name, event.date, event.endDate]);
    sendJson(response, 201, event);
    return;
  }
  if (request.method === "DELETE" && parts.length === 5 && parts[3] === "events") {
    const removed = await database.execute("DELETE FROM events WHERE id = ? AND team_id = ?", [parts[4], team.id]);
    if (!removed.rowsAffected) throw new HttpError("Evenement niet gevonden.", 404);
    sendJson(response, 200, {});
    return;
  }

  if (request.method === "POST" && parts.length === 4 && parts[3] === "invitations") {
    const body = await readJson(request);
    const email = emailAddress(body.email);
    if (team.members.some((member) => member.email === email && member.userId)) {
      throw new HttpError("Dit e-mailadres hoort al bij een teamlid.", 409);
    }
    await accounts.sendInvitation(team, email);
    sendJson(response, 201, { message: "Uitnodiging per e-mail verstuurd." });
    return;
  }
  if (request.method === "PATCH" && parts.length === 4 && parts[3] === "profile") {
    const body = await readJson(request);
    const name = requiredText(body.name, "Naam");
    const schoolHolidayRegion = body.schoolHolidayRegion === undefined ? user.schoolHolidayRegion : body.schoolHolidayRegion;
    const language = await accounts.updateName(user, name, body.language, schoolHolidayRegion);
    ownMember.name = name;
    sendJson(response, 200, { ...ownMember, language, schoolHolidayRegion });
    return;
  }

  if (
    request.method === "PATCH" &&
    parts.length === 7 &&
    parts[3] === "members" &&
    parts[5] === "days"
  ) {
    const member = team.members.find((item) => item.id === parts[4]);
    if (!member) throw new HttpError("Teamlid niet gevonden.", 404);
    const date = validDate(parts[6], "Kalenderdag");
    const body = await readJson(request);
    if (member.userId !== user.id && body.confirmOtherMember !== true) {
      throw new HttpError("Bevestig dat je de kalenderdag van een ander teamlid wilt wijzigen.", 409);
    }
    const statuses = ["schedule", "working", "vacation", "leave", "study", "part-time"];
    if (!statuses.includes(body.status)) {
      throw new HttpError("Kies een geldige dagindeling.");
    }
    const period = body.period === undefined ? "full" : body.period;
    if (!["full", "morning", "afternoon"].includes(period) ||
        (period !== "full" && !["vacation", "leave", "study"].includes(body.status))) {
      throw new HttpError("Kies een geldig dagdeel voor vakantie, verlof of studie.");
    }
    if (body.status === "schedule") {
      delete member.dayOverrides[date];
    } else {
      member.dayOverrides[date] = period === "full" ? body.status : { status: body.status, period };
    }
    await database.setDay(member.id, date, body.status, period);
    sendJson(response, 200, member);
    return;
  }

  if (
    request.method === "PATCH" &&
    parts.length === 6 &&
    parts[3] === "members" &&
    parts[5] === "schedule"
  ) {
    const member = team.members.find((item) => item.id === parts[4]);
    if (!member) {
      sendJson(response, 404, { error: "Teamlid niet gevonden." });
      return;
    }
    if (member.userId !== user.id) throw new HttpError("Je kunt alleen je eigen werkschema wijzigen.", 403);
    const body = await readJson(request);
    if (typeof body.isBiweekly !== "boolean") {
      throw requestError("Het werkschema moet wekelijks of tweewekelijks zijn.");
    }
    const workingDays = validWorkingDays(body.workingDays, "Werkdagen van week 1");
    const biweeklyWorkingDays = validWorkingDays(
      body.biweeklyWorkingDays,
      "Werkdagen van week 2",
    );
    let scheduleAnchorDate = null;
    if (body.isBiweekly) {
      const anchorDate = validDate(body.scheduleAnchorDate, "Startdatum van het werkschema");
      if (new Date(`${anchorDate}T00:00:00.000Z`).getUTCDay() !== 1) {
        throw requestError("Een tweewekelijks werkschema moet op een maandag beginnen.");
      }
      scheduleAnchorDate = anchorDate;
    }
    Object.assign(member, { workingDays, biweeklyWorkingDays, isBiweekly: body.isBiweekly, scheduleAnchorDate });
    const updated = await database.updateCalendar(member.id, (data) => {
      Object.assign(data, { workingDays, biweeklyWorkingDays, isBiweekly: body.isBiweekly, scheduleAnchorDate });
    });
    if (!updated) await database.execute(`UPDATE members SET working_days = ?, biweekly_working_days = ?, is_biweekly = ?,
      schedule_anchor_date = ? WHERE id = ?`,
    [JSON.stringify(workingDays), JSON.stringify(biweeklyWorkingDays), body.isBiweekly ? 1 : 0, scheduleAnchorDate, member.id]);
    sendJson(response, 200, member);
    return;
  }

  if (request.method === "POST" && parts.length === 4 && parts[3] === "holidays") {
    const body = await readJson(request);
    const member = team.members.find((item) => item.id === body.memberId);
    if (!member) {
      sendJson(response, 404, { error: "Teamlid niet gevonden." });
      return;
    }
    if (member.userId !== user.id) throw new HttpError("Je kunt alleen je eigen vakanties vastleggen.", 403);
    const startDate = validDate(body.startDate, "Begindatum van de vakantie");
    const endDate = validDate(body.endDate, "Einddatum van de vakantie");
    if (startDate > endDate) {
      throw requestError("De einddatum van de vakantie mag niet voor de begindatum liggen.");
    }
    const holiday = {
      id: randomUUID(),
      label: requiredText(body.label ?? "Vakantie", "Vakantieomschrijving"),
      startDate,
      endDate,
    };
    const updated = await database.updateCalendar(member.id, (data) => data.holidays.push(holiday));
    if (!updated) await database.execute("INSERT INTO holidays(id, member_id, label, start_date, end_date) VALUES (?, ?, ?, ?, ?)",
      [holiday.id, member.id, holiday.label, holiday.startDate, holiday.endDate]);
    sendJson(response, 201, holiday);
    return;
  }

  sendJson(response, 404, { error: "API-eindpunt niet gevonden." });
}

const publicFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/profile", ["index.html", "text/html; charset=utf-8"]],
  ["/events", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/calendar.js", ["calendar.js", "text/javascript; charset=utf-8"]],
  ["/i18n.js", ["i18n.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/favicon.png", ["favicon.png", "image/png"]],
  ["/favicon.svg", ["favicon.svg", "image/svg+xml"]],
]);

const server = createServer(async (request, response) => {
  response.language = browserLanguage([request.headers["accept-language"]?.split(",")[0].split(";")[0] ?? "nl"]);
  const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  if (url.pathname.startsWith("/api/")) {
    try {
      await handleApi(request, response, url);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) {
        console.error(error);
      }
      sendJson(response, status, {
        error:
          status !== 500
            ? error.message
            : "Het verzoek kon niet worden verwerkt. Probeer het opnieuw.",
      });
    }
    return;
  }

  const file = publicFiles.get(url.pathname);
  if (!file || request.method !== "GET") {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Niet gevonden");
    return;
  }

  response.writeHead(200, { "content-type": file[1] });
  response.end(readFileSync(join(root, "public", file[0])));
});

const host = process.env.HOST ?? (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
server.on("close", () => database.close());
process.once("SIGTERM", () => server.close());
process.once("SIGINT", () => server.close());
server.listen(port, host, () => {
  console.log(`Holiday planner listening on http://${host}:${port}`);
});
