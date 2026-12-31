import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { newMember, memberInsert } from "./database.js";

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

export function createAccounts(database, baseURL) {
  const userColumns = "id, username, email, name, salt, password_hash AS passwordHash";
  function publicUser(user) {
    return { id: user.id, username: user.username, email: user.email, name: user.name };
  }
  async function sessionUser(request) {
    const token = (request.headers.cookie ?? "").split(";").map((part) => part.trim())
      .find((part) => part.startsWith("planner_session="))?.slice("planner_session=".length);
    if (!token) return null;
    const result = await database.execute(`SELECT u.id, u.username, u.email, u.name, u.salt, u.password_hash AS passwordHash
      FROM users u JOIN sessions s ON s.user_id = u.id WHERE s.hash = ? AND s.expires > ?`, [tokenHash(token), Date.now()]);
    return result.rows[0] ?? null;
  }
  async function setSession(response, user) {
    const token = randomBytes(32).toString("hex");
    await database.batch([
      { sql: "DELETE FROM sessions WHERE expires <= ?", args: [Date.now()] },
      { sql: "INSERT INTO sessions(hash, user_id, expires) VALUES (?, ?, ?)",
        args: [tokenHash(token), user.id, Date.now() + 7 * 86_400_000] },
    ]);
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
    if (typeof body.password !== "string" || body.password.length < 12 || body.password.length > 128) {
      throw new HttpError("Het wachtwoord moet tussen 12 en 128 tekens bevatten.");
    }
    const duplicate = await database.execute("SELECT id FROM users WHERE username = ? OR email = ?", [username, email]);
    if (duplicate.rows.length) {
      throw new HttpError("De gebruikersnaam of het e-mailadres is al geregistreerd.", 409);
    }
    const salt = randomBytes(16).toString("hex");
    const hash = (await scrypt(body.password, salt, 64)).toString("hex");
    const user = { id: randomUUID(), username, email, name, salt, passwordHash: hash };
    return database.transaction(async (transaction) => {
      const execute = (sql, args = []) => transaction.execute({ sql, args });
      const currentInvitation = body.invite ? await invitationFor(body.invite, execute) : null;
      const duplicate = await execute("SELECT id FROM users WHERE username = ? OR email = ?", [username, email]);
      if (duplicate.rows.length) throw new HttpError("De gebruikersnaam of het e-mailadres is al geregistreerd.", 409);
      await execute("INSERT INTO users(id, username, email, name, salt, password_hash) VALUES (?, ?, ?, ?, ?, ?)",
        [user.id, username, email, name, salt, hash]);
      if (currentInvitation) {
        await transaction.execute(memberInsert(currentInvitation.teamId, newMember(user)));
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
  async function sendInvitation(team, email) {
    if (!process.env.RESEND_API_KEY) throw new HttpError("Uitnodigingen per e-mail zijn niet ingesteld. Stel RESEND_API_KEY in op de server.", 503);
    const { invitation, link } = newInvitation(team.id, email);
    await database.execute("INSERT INTO invitations(hash, team_id, email, expires, used) VALUES (?, ?, ?, ?, 0)",
      [invitation.hash, invitation.teamId, invitation.email, invitation.expires]);
    let response;
    try {
      response = await fetch(`${process.env.RESEND_API_URL ?? "https://api.resend.com"}/emails`, {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({
          from: process.env.INVITATION_FROM ?? "vakantieplanner@rath-daad.nl",
          to: [email],
          subject: "Uitnodiging voor de vakantieplanner",
          text: `Je bent uitgenodigd voor ${team.name}.\nMaak je account aan: ${link}\nDeze link verloopt na zeven dagen.`,
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      console.error("Invitation email request failed:", error.message);
      await database.execute("DELETE FROM invitations WHERE hash = ?", [invitation.hash]);
      throw new HttpError("De uitnodiging kon niet per e-mail worden verstuurd. Probeer het opnieuw.", 502);
    }
    if (!response.ok) {
      console.error("Invitation email service returned HTTP", response.status);
      await database.execute("DELETE FROM invitations WHERE hash = ?", [invitation.hash]);
      throw new HttpError("De uitnodiging kon niet per e-mail worden verstuurd. Probeer het opnieuw.", 502);
    }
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
  async function updateName(user, name, memberId) {
    const validName = text(name, "Naam");
    await database.batch([
      { sql: "UPDATE users SET name = ? WHERE id = ?", args: [validName, user.id] },
      { sql: "UPDATE members SET name = ? WHERE id = ? AND user_id = ?", args: [validName, memberId, user.id] },
    ]);
  }
  return { publicUser, sessionUser, setSession, invitationFor, register, login, logout, sendInvitation, bootstrap, updateName };
}
