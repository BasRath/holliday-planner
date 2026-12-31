import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const directory = fileURLToPath(new URL("./e2e/features/", import.meta.url));
for (const file of readdirSync(directory).filter((name) => name.endsWith(".feature"))) {
  test(`${file}: every scenario has exactly one Given, When and Then, in order`, () => {
    let scenario;
    const scenarios = [];
    for (const [index, line] of readFileSync(`${directory}/${file}`, "utf8").split("\n").entries()) {
      const heading = line.match(/^\s*Scenario(?: Outline)?:\s*(.+)$/);
      if (heading) {
        scenario = { name: heading[1], line: index + 1, keywords: [] };
        scenarios.push(scenario);
      } else if (scenario) {
        const step = line.match(/^\s*(Given|When|Then|And|But)\s/);
        if (step) {
          assert.ok(!["And", "But"].includes(step[1]) || scenario.keywords.length > 0,
            `${file}:${index + 1}: And/But must follow Given, When or Then`);
          if (step[1] !== "And" && step[1] !== "But") scenario.keywords.push(step[1]);
        }
      }
    }
    assert.ok(scenarios.length, `${file} must contain scenarios`);
    for (const scenario of scenarios) {
      assert.deepEqual(scenario.keywords, ["Given", "When", "Then"], `${file}:${scenario.line}: ${scenario.name}`);
    }
  });
}
