import { test } from "node:test";
import assert from "node:assert/strict";
import { createSchoolHolidayService } from "../school-holidays.js";

const root = "https://www.rijksoverheid.nl/themas/onderwijs/schoolvakanties/overzicht-schoolvakanties-per-schooljaar";

function index(years) {
  return years.map((year) => `<a href="${root}/overzicht-schoolvakanties-${year}-${year + 1}">Year</a>`).join("");
}

function page(year) {
  const rows = [
    ["Herfstvakantie", `10 oktober t/m 18 oktober ${year}`],
    ["Kerstvakantie", `19 december ${year} t/m 3 januari ${year + 1}`],
    ["Voorjaarsvakantie", `20 februari t/m 28 februari ${year + 1}`],
    ["Meivakantie", `24 april t/m 2 mei ${year + 1}`],
    ["Zomervakantie", `10 juli t/m 22 augustus ${year + 1}`],
  ];
  return `<table><thead><tr><th></th><th>Regio Noord</th><th>Regio Midden</th><th>Regio Zuid</th></tr></thead>
    <tbody>${rows.map(([name, date]) => `<tr><th>${name}</th><td>${date}</td><td>${date}</td><td>${date}</td></tr>`).join("")}</tbody></table>`;
}

function source(initialYears) {
  let years = initialYears;
  const calls = [];
  const fetch = async (input, options) => {
    const url = String(input);
    calls.push({ url, options });
    if (url === root) return new Response(index(years));
    const match = url.match(/overzicht-schoolvakanties-(\d{4})-\d{4}$/);
    if (!match || !years.includes(Number(match[1]))) return new Response("", { status: 404 });
    return new Response(page(Number(match[1])));
  };
  return { fetch, calls, setYears: (value) => { years = value; } };
}

test("overlapping dates are included for the next twelve months, with all regions and school years", async () => {
  const mock = source([2026, 2027, 2028]);
  const service = createSchoolHolidayService({ fetch: mock.fetch });
  const result = await service.get("2027-01-02");
  assert.equal(result.from, "2027-01-02");
  assert.equal(result.until, "2028-01-02");
  assert.deepEqual(result.missingYears, []);
  assert.equal(result.holidays.filter((entry) => entry.name === "Kerstvakantie").length, 6);
  assert.deepEqual(new Set(result.holidays.filter((entry) => entry.name === "Kerstvakantie").map((entry) => entry.schoolYear)),
    new Set(["2026-2027", "2027-2028"]));
  assert.deepEqual(new Set(result.holidays.map((entry) => entry.region)), new Set(["north", "central", "south"]));
  assert.ok(result.holidays.some((entry) => entry.startDate === "2026-12-19" && entry.endDate === "2027-01-03"));
  assert.ok(result.holidays.every((entry) => entry.endDate >= result.from && entry.startDate < result.until));
  assert.equal(mock.calls.length, 3);
  assert.ok(mock.calls.every(({ url, options }) => url.startsWith(root) && options.redirect === "error" && !options.headers));
  assert.deepEqual(await service.get("2027-01-02"), result);
  assert.equal(mock.calls.length, 3);
});

test("uses a clamped twelve-month exclusive boundary on leap day", async () => {
  const mock = source([2027, 2028]);
  const result = await createSchoolHolidayService({ fetch: mock.fetch }).get("2028-02-29");
  assert.equal(result.until, "2029-02-28");
  assert.ok(result.holidays.every((entry) => entry.endDate >= result.from && entry.startDate < result.until));
  assert.ok(!result.holidays.some((entry) => entry.endDate === "2028-02-28"));
  await assert.rejects(createSchoolHolidayService({ fetch: mock.fetch }).get("2027-02-29"), /datum/i);
});

test("includes a holiday ending today but excludes one ending yesterday or starting at the exclusive boundary", async () => {
  const mock = source([2026, 2027]);
  const fetch = async (url, options) => {
    if (String(url) === root) return mock.fetch(url, options);
    if (String(url).endsWith("2026-2027")) {
      return new Response(page(2026)
        .replaceAll("19 december 2026 t/m 3 januari 2027", "1 januari t/m 1 januari 2027")
        .replaceAll("20 februari t/m 28 februari 2027", "2 januari t/m 2 januari 2027"));
    }
    return new Response(page(2027).replaceAll("19 december 2027 t/m 3 januari 2028", "2 januari t/m 3 januari 2028"));
  };
  const result = await createSchoolHolidayService({ fetch }).get("2027-01-02");
  assert.ok(result.holidays.some((entry) => entry.endDate === "2027-01-02"));
  assert.ok(!result.holidays.some((entry) => entry.endDate === "2027-01-01"));
  assert.ok(!result.holidays.some((entry) => entry.startDate === "2028-01-02"));
});

test("discovers newly published school years after the cache expires and reports incomplete coverage", async () => {
  const mock = source([2027]);
  let now = 0;
  const service = createSchoolHolidayService({ fetch: mock.fetch, now: () => now });
  const partial = await service.get("2028-01-02");
  assert.deepEqual(partial.missingYears, ["2028-2029"]);
  mock.setYears([2027, 2028]);
  now += 25 * 60 * 60 * 1000;
  const complete = await service.get("2028-01-02");
  assert.deepEqual(complete.missingYears, []);
  assert.ok(complete.holidays.some((entry) => entry.startDate === "2028-10-10"));
});

test("does not report an irrelevant previous or following school year as missing", async () => {
  const mock = source([2027, 2028]);
  const result = await createSchoolHolidayService({ fetch: mock.fetch }).get("2027-10-02");
  assert.deepEqual(result.missingYears, []);
  assert.equal(mock.calls.length, 3);
});

test("rejects malformed or unavailable government pages instead of returning incomplete success", async () => {
  const mock = source([2026, 2027]);
  const malformed = createSchoolHolidayService({ fetch: async (url, options) => {
    if (String(url) === root) return mock.fetch(url, options);
    return new Response("<table><tr><th>changed format</th></tr></table>");
  } });
  await assert.rejects(malformed.get("2027-01-02"));
  const offline = createSchoolHolidayService({ fetch: async () => { throw new Error("offline"); } });
  await assert.rejects(offline.get("2027-01-02"));
});

test("shares in-flight source requests between concurrent callers", async () => {
  const mock = source([2026, 2027]);
  const service = createSchoolHolidayService({ fetch: mock.fetch });
  const [first, second] = await Promise.all([service.get("2027-01-02"), service.get("2027-01-02")]);
  assert.deepEqual(first, second);
  assert.equal(mock.calls.length, 3);
});
