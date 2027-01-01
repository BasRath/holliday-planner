import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createAccounts, HttpError, emailAddress } from "./accounts.js";
import { createDatabase, newMember, memberInsert } from "./database.js";
import { loadEnvironment, registrationSettings } from "./configuration.js";
import { browserLanguage, translateError } from "./public/i18n.js";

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
  if (request.method === "POST" && url.pathname === "/api/teams") {
    const body = await readJson(request);
    const team = { id: randomUUID(), name: requiredText(body.name, "Teamnaam"), authEnabled: true, members: [newMember(user)], events: [] };
    await database.batch([
      { sql: "INSERT INTO teams(id, name, auth_enabled) VALUES (?, ?, 1)", args: [team.id, team.name] },
      memberInsert(team.id, team.members[0]),
    ]);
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

  if (request.method === "GET" && parts.length === 3) {
    sendJson(response, 200, team);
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
    const language = await accounts.updateName(user, name, ownMember.id, body.language);
    ownMember.name = name;
    sendJson(response, 200, { ...ownMember, language });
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
    await database.execute(`UPDATE members SET working_days = ?, biweekly_working_days = ?, is_biweekly = ?,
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
    await database.execute("INSERT INTO holidays(id, member_id, label, start_date, end_date) VALUES (?, ?, ?, ?, ?)",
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
  ["/i18n.js", ["i18n.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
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
