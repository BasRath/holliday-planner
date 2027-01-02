import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { newMember, memberInsert, initializeMemberCalendar } from "./database.js";

const scrypt = promisify(scryptCallback);
export class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function text(value, label, maxLength = 80) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(`${label} moet tussen 1 en ${maxLength} tekens bevatten.`);
  }
  return value.trim();
}

export function emailAddress(value) {
  const email = text(value, "E-mailadres", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError("Voer een geldig e-mailadres in.");
  }
  return email;
}

const tokenHash = (token) => createHash("sha256").update(token).digest("hex");

function validatePassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 128) {
    throw new HttpError("Het wachtwoord moet tussen 12 en 128 tekens bevatten.");
  }
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return { salt, hash: (await scrypt(password, salt, 64)).toString("hex") };
}

export function createAccounts(database, baseURL) {
  const userColumns = "id, username, email, name, language, school_holiday_region AS schoolHolidayRegion, salt, password_hash AS passwordHash";
  function publicUser(user) {
    return { id: user.id, username: user.username, email: user.email, name: user.name, language: user.language ?? null,
      schoolHolidayRegion: user.schoolHolidayRegion ?? "all" };
  }
  async function sessionUser(request) {
    const token = (request.headers.cookie ?? "").split(";").map((part) => part.trim())
      .find((part) => part.startsWith("planner_session="))?.slice("planner_session=".length);
    if (!token) return null;
    const result = await database.execute(`SELECT u.id, u.username, u.email, u.name, u.language,
      u.school_holiday_region AS schoolHolidayRegion, u.salt, u.password_hash AS passwordHash
      FROM users u JOIN sessions s ON s.user_id = u.id WHERE s.hash = ? AND s.expires > ?`, [tokenHash(token), Date.now()]);
    return result.rows[0] ?? null;
  }
  async function setSession(response, user) {
    const token = randomBytes(32).toString("hex");
    const results = await database.batch([
      { sql: "DELETE FROM sessions WHERE expires <= ?", args: [Date.now()] },
      { sql: "INSERT INTO sessions(hash, user_id, expires) SELECT ?, id, ? FROM users WHERE id = ? AND password_hash = ?",
        args: [tokenHash(token), Date.now() + 7 * 86_400_000, user.id, user.passwordHash] },
    ]);
    if (!results[1].rowsAffected) throw new HttpError("Je inloggegevens zijn gewijzigd. Log opnieuw in.", 401);
    response.setHeader("set-cookie",
      `planner_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${baseURL.startsWith("https:") ? "; Secure" : ""}`);
  }
  async function invitationFor(token, execute = database.execute) {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) throw new HttpError("Ongeldige uitnodiging.", 404);
    const result = await execute(`SELECT hash, team_id AS teamId, email, expires, used FROM invitations
      WHERE hash = ? AND used = 0 AND expires > ?`, [tokenHash(token), Date.now()]);
    const invitation = result.rows[0];
    if (!invitation) throw new HttpError("Deze uitnodiging is ongeldig, verlopen of al geaccepteerd.", 410);
    return invitation;
  }
  function newInvitation(teamId, email) {
    const token = randomBytes(32).toString("hex");
    const invitation = { hash: tokenHash(token), teamId, email, expires: Date.now() + 7 * 86_400_000, used: false };
    return { invitation, link: `${baseURL}/?invite=${token}` };
  }
  async function register(body) {
    const invitation = body.invite ? await invitationFor(body.invite) : null;
    const username = text(body.username, "Gebruikersnaam", 40).toLowerCase();
    if (!/^[a-z0-9_.-]+$/.test(username)) throw new HttpError("Gebruik letters, cijfers, punten, onderstrepingstekens of koppeltekens voor je gebruikersnaam.");
    const email = invitation ? invitation.email : emailAddress(body.email);
    const name = text(body.name, "Naam");
    validatePassword(body.password);
    const duplicate = await database.execute("SELECT id FROM users WHERE username = ? OR email = ?", [username, email]);
    if (duplicate.rows.length) {
      throw new HttpError("De gebruikersnaam of het e-mailadres is al geregistreerd.", 409);
    }
    const { salt, hash } = await hashPassword(body.password);
    const user = { id: randomUUID(), username, email, name, salt, passwordHash: hash };
    return database.transaction(async (transaction) => {
      const execute = (sql, args = []) => transaction.execute({ sql, args });
      const currentInvitation = body.invite ? await invitationFor(body.invite, execute) : null;
      const duplicate = await execute("SELECT id FROM users WHERE username = ? OR email = ?", [username, email]);
      if (duplicate.rows.length) throw new HttpError("De gebruikersnaam of het e-mailadres is al geregistreerd.", 409);
      await execute("INSERT INTO users(id, username, email, name, salt, password_hash) VALUES (?, ?, ?, ?, ?, ?)",
        [user.id, username, email, name, salt, hash]);
      if (currentInvitation) {
        const member = newMember(user);
        await transaction.execute(memberInsert(currentInvitation.teamId, member));
        await initializeMemberCalendar(transaction, member);
        await execute("UPDATE invitations SET used = 1 WHERE hash = ?", [currentInvitation.hash]);
      }
      return { user, invitation: currentInvitation };
    });
  }
  const loginAttempts = new Map();
  async function login(body, address) {
    const key = address;
    const attempt = loginAttempts.get(key);
    if (attempt && attempt.count >= 10 && attempt.until > Date.now()) {
      throw new HttpError("Te veel inlogpogingen. Probeer het over 15 minuten opnieuw.", 429);
    }
    const username = text(body.username, "Gebruikersnaam", 40).toLowerCase();
    if (typeof body.password !== "string" || body.password.length > 128) throw new HttpError("Ongeldige gebruikersnaam of wachtwoord.", 401);
    const user = (await database.execute(`SELECT ${userColumns} FROM users WHERE username = ?`, [username])).rows[0];
    const hash = await scrypt(body.password, user?.salt ?? "invalid-user-salt", 64);
    if (!user || !timingSafeEqual(hash, Buffer.from(user.passwordHash, "hex"))) {
      loginAttempts.set(key, { count: attempt?.until > Date.now() ? attempt.count + 1 : 1, until: Date.now() + 900_000 });
      throw new HttpError("Ongeldige gebruikersnaam of wachtwoord.", 401);
    }
    loginAttempts.delete(key);
    return user;
  }
  async function logout(request, response) {
    const token = (request.headers.cookie ?? "").match(/(?:^|;\s*)planner_session=([^;]+)/)?.[1];
    if (token) await database.execute("DELETE FROM sessions WHERE hash = ?", [tokenHash(token)]);
    response.setHeader("set-cookie", "planner_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
  }
  async function acceptInvitation(token, user) {
    return database.transaction(async (transaction) => {
      const execute = (sql, args = []) => transaction.execute({ sql, args });
      const invitation = await invitationFor(token, execute);
      if (invitation.email !== user.email) {
        throw new HttpError("Deze uitnodiging hoort bij een ander e-mailadres.", 403);
      }
      const existing = await execute("SELECT id FROM members WHERE team_id = ? AND user_id = ?", [invitation.teamId, user.id]);
      if (existing.rows.length) throw new HttpError("Je bent al lid van dit team.", 409);
      const member = newMember(user);
      await transaction.execute(memberInsert(invitation.teamId, member));
      await initializeMemberCalendar(transaction, member);
      await execute("UPDATE invitations SET used = 1 WHERE hash = ?", [invitation.hash]);
      return invitation.teamId;
    });
  }
  async function sendEmail(email, subject, message, failureMessage) {
    let response;
    try {
      response = await fetch(`${process.env.RESEND_API_URL ?? "https://api.resend.com"}/emails`, {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({
          from: process.env.INVITATION_FROM ?? "vakantieplanner@rath-daad.nl",
          to: [email],
          subject,
          text: message,
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      console.error("Email request failed:", error.message);
      throw new HttpError(failureMessage, 502);
    }
    if (!response.ok) {
      console.error("Email service returned HTTP", response.status);
      throw new HttpError(failureMessage, 502);
    }
  }
  async function sendInvitation(team, email) {
    if (!process.env.RESEND_API_KEY) throw new HttpError("Uitnodigingen per e-mail zijn niet ingesteld. Stel RESEND_API_KEY in op de server.", 503);
    const { invitation, link } = newInvitation(team.id, email);
    await database.execute("INSERT INTO invitations(hash, team_id, email, expires, used) VALUES (?, ?, ?, ?, 0)",
      [invitation.hash, invitation.teamId, invitation.email, invitation.expires]);
    try {
      await sendEmail(email, "Uitnodiging voor de vakantieplanner",
        `Je bent uitgenodigd voor ${team.name}.\nMaak je account aan: ${link}\nDeze link verloopt na zeven dagen.`,
        "De uitnodiging kon niet per e-mail worden verstuurd. Probeer het opnieuw.");
    } catch (error) {
      await database.execute("DELETE FROM invitations WHERE hash = ?", [invitation.hash]);
      throw error;
    }
  }
  const recoveryAttempts = new Map();
  async function requestPasswordReset(body, address) {
    const email = emailAddress(body.email);
    const now = Date.now();
    for (const [key, attempt] of recoveryAttempts) {
      if (attempt.until <= now) recoveryAttempts.delete(key);
    }
    const limits = [[`address:${address}`, 20], [`email:${email}`, 3]];
    for (const [key, limit] of limits) {
      if ((recoveryAttempts.get(key)?.count ?? 0) >= limit) {
        throw new HttpError("Te veel herstelverzoeken. Probeer het over 15 minuten opnieuw.", 429);
      }
    }
    for (const [key] of limits) {
      const attempt = recoveryAttempts.get(key);
      recoveryAttempts.set(key, { count: (attempt?.count ?? 0) + 1, until: attempt?.until ?? now + 900_000 });
    }
    if (!process.env.RESEND_API_KEY) throw new HttpError("Wachtwoordherstel per e-mail is niet ingesteld. Stel RESEND_API_KEY in op de server.", 503);
    const user = (await database.execute("SELECT id, username FROM users WHERE email = ?", [email])).rows[0];
    // The public response must not reveal whether an email address has an account.
    if (!user) return;
    const token = randomBytes(32).toString("hex");
    const hash = tokenHash(token);
    await database.batch([
      { sql: "DELETE FROM password_resets WHERE expires <= ?", args: [now] },
      { sql: "INSERT INTO password_resets(hash, user_id, expires) VALUES (?, ?, ?)", args: [hash, user.id, now + 30 * 60_000] },
    ]);
    try {
      await sendEmail(email, "Herstel je wachtwoord",
        `Gebruikersnaam: ${user.username}\nKies een nieuw wachtwoord: ${baseURL}/?reset=${token}\nDeze link verloopt na 30 minuten en kan eenmaal worden gebruikt.\nHeb je dit niet aangevraagd? Dan kun je deze e-mail negeren.`,
        "De herstellink kon niet per e-mail worden verstuurd. Probeer het opnieuw.");
    } catch (error) {
      await database.execute("DELETE FROM password_resets WHERE hash = ?", [hash]);
      throw error;
    }
  }
  async function passwordResetFor(token, execute = database.execute) {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
      throw new HttpError("Deze herstellink is ongeldig, verlopen of al gebruikt.", 410);
    }
    const reset = (await execute("SELECT user_id AS userId FROM password_resets WHERE hash = ? AND expires > ?",
      [tokenHash(token), Date.now()])).rows[0];
    if (!reset) throw new HttpError("Deze herstellink is ongeldig, verlopen of al gebruikt.", 410);
    return reset;
  }
  async function resetPassword(body) {
    validatePassword(body.password);
    await passwordResetFor(body.token);
    const { salt, hash } = await hashPassword(body.password);
    await database.transaction(async (transaction) => {
      const execute = (sql, args = []) => transaction.execute({ sql, args });
      const reset = await passwordResetFor(body.token, execute);
      await execute("UPDATE users SET salt = ?, password_hash = ? WHERE id = ?", [salt, hash, reset.userId]);
      await execute("DELETE FROM sessions WHERE user_id = ?", [reset.userId]);
      await execute("DELETE FROM password_resets WHERE user_id = ?", [reset.userId]);
    });
  }
  async function bootstrap(team) {
    const { invitation, link } = newInvitation(team.id, `${randomBytes(6).toString("hex")}@rath-daad.nl`);
    await database.batch([
      { sql: "INSERT INTO invitations(hash, team_id, email, expires, used) VALUES (?, ?, ?, ?, 0)",
        args: [invitation.hash, invitation.teamId, invitation.email, invitation.expires] },
      { sql: "UPDATE teams SET auth_enabled = 1 WHERE id = ?", args: [team.id] },
    ]);
    return link;
  }
  async function updateName(user, name, language = user.language ?? null, schoolHolidayRegion = user.schoolHolidayRegion ?? "all") {
    const validName = text(name, "Naam");
    if (language !== null && !["en", "nl"].includes(language)) {
      throw new HttpError("Kies Nederlands, Engels of de browsertaal.");
    }
    if (!["all", "north", "central", "south"].includes(schoolHolidayRegion)) {
      throw new HttpError("Kies een geldige schoolvakantieregio.");
    }
    await database.batch([
      { sql: "UPDATE users SET name = ?, language = ?, school_holiday_region = ? WHERE id = ?",
        args: [validName, language, schoolHolidayRegion, user.id] },
      { sql: "UPDATE members SET name = ? WHERE user_id = ?", args: [validName, user.id] },
    ]);
    return language;
  }
  return { publicUser, sessionUser, setSession, invitationFor, acceptInvitation, register, login, logout, sendInvitation, bootstrap, updateName,
    requestPasswordReset, resetPassword };
}
