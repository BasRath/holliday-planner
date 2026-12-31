import { test } from "node:test";
import assert from "node:assert/strict";
import { registrationSettings } from "../configuration.js";

test("public registration stays enabled by default and closed registration requires a valid bootstrap email", () => {
  assert.deepEqual(registrationSettings({}), { allowRegistration: true, bootstrapEmail: undefined });
  assert.deepEqual(registrationSettings({ ALLOW_REGISTRATION: "false", BOOTSTRAP_EMAIL: " Sam@Example.test " }),
    { allowRegistration: false, bootstrapEmail: "sam@example.test" });
  assert.throws(() => registrationSettings({ ALLOW_REGISTRATION: "false" }), /BOOTSTRAP_EMAIL/);
  assert.throws(() => registrationSettings({ ALLOW_REGISTRATION: "false", BOOTSTRAP_EMAIL: "invalid" }), /e-mailadres/i);
});

test("invalid registration switches fail explicitly rather than enabling registration", () => {
  for (const value of ["", "0", "FALSE", "yes"]) {
    assert.throws(() => registrationSettings({ ALLOW_REGISTRATION: value }), /ALLOW_REGISTRATION/);
  }
});
