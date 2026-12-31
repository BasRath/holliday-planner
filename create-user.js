import { parseArgs } from "node:util";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { pathToFileURL } from "node:url";
import { createAccounts } from "./accounts.js";
import { createDatabase, databaseSettings } from "./database.js";
import { loadEnvironment, registrationSettings } from "./configuration.js";

function bootstrapSettings(env) {
  const database = databaseSettings(env);
  if (database.local) throw new Error("Accountaanmaak via de commandoregel vereist een geconfigureerde Turso-database.");
  const { bootstrapEmail } = registrationSettings(env);
  if (!bootstrapEmail) throw new Error("Stel BOOTSTRAP_EMAIL in voor het account dat je wilt aanmaken.");
  return { ...database, bootstrapEmail };
}

export async function provisionUser(env, credentials, openDatabase = createDatabase) {
  const { bootstrapEmail } = bootstrapSettings(env);
  const database = await openDatabase(env);
  try {
    const accounts = createAccounts(database, env.APP_BASE_URL ?? "http://127.0.0.1:4173");
    const { user } = await accounts.register({
      username: credentials.username, name: credentials.name ?? credentials.username,
      password: credentials.password, email: bootstrapEmail,
    });
    return accounts.publicUser(user);
  } finally {
    database.close();
  }
}

export async function readPassword(prompt, input = process.stdin, output = process.stdout) {
  if (!input.isTTY || !output.isTTY) throw new Error("Voer dit commando uit in een interactieve terminal om het wachtwoord veilig in te voeren.");
  const silentOutput = new Writable({ write(chunk, encoding, callback) { callback(); } });
  const reader = createInterface({ input, output: silentOutput, terminal: true, historySize: 0 });
  output.write(prompt);
  try {
    return await new Promise((resolve, reject) => {
      reader.once("line", resolve);
      reader.once("SIGINT", () => reject(new Error("Afgebroken.")));
      reader.once("close", () => reject(new Error("Geen wachtwoord ontvangen.")));
    });
  } finally {
    reader.close();
    silentOutput.end();
    output.write("\n");
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    username: { type: "string" }, name: { type: "string" }, help: { type: "boolean" },
  } });
  if (values.help) {
    console.log('Gebruik: npm run create-user -- --username <gebruikersnaam> [--name "Naam"]\nConfigureer TURSO_DATABASE_URL, TURSO_AUTH_TOKEN en BOOTSTRAP_EMAIL. Het wachtwoord wordt interactief gevraagd.');
    return;
  }
  loadEnvironment();
  if (!values.username) throw new Error("Geef een gebruikersnaam op met --username.");
  const settings = bootstrapSettings(process.env);
  console.log(`Database: Turso (${new URL(settings.url).hostname})`);
  const password = await readPassword("Wachtwoord: ");
  const confirmation = await readPassword("Bevestig wachtwoord: ");
  if (password !== confirmation) throw new Error("De wachtwoorden komen niet overeen.");
  const user = await provisionUser(process.env, { username: values.username, name: values.name, password });
  console.log(`Account aangemaakt voor ${user.email} met gebruikersnaam ${user.username}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
