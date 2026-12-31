import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { emailAddress } from "./accounts.js";

export function loadEnvironment() {
  const file = fileURLToPath(new URL("./.env", import.meta.url));
  if (process.env.NODE_ENV !== "test" && existsSync(file)) process.loadEnvFile(file);
}

export function registrationSettings(env = process.env) {
  const value = env.ALLOW_REGISTRATION ?? "true";
  if (!["true", "false"].includes(value)) {
    throw new Error("ALLOW_REGISTRATION moet true of false zijn.");
  }
  if (value === "false" && !env.BOOTSTRAP_EMAIL?.trim()) {
    throw new Error("Stel BOOTSTRAP_EMAIL in wanneer publieke accountregistratie is uitgeschakeld.");
  }
  return { allowRegistration: value === "true",
    bootstrapEmail: env.BOOTSTRAP_EMAIL ? emailAddress(env.BOOTSTRAP_EMAIL) : undefined };
}
