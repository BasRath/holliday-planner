import { test } from "node:test";
import { strict as assert } from "node:assert";
import { availablePeriods, getPublicHolidays, memberWorksOnDate } from "../public/calendar.js";

test("public holidays preserve four-digit years below 100", () => {
  const holidays = getPublicHolidays(4);
  assert.equal(holidays.get("0004-01-01"), "Nieuwjaarsdag");
  assert.equal(holidays.get("0004-04-27"), "Koningsdag");
  assert.equal(holidays.get("0004-12-25"), "Eerste Kerstdag");
  for (const date of holidays.keys()) assert.match(date, /^0004-/);
});

test("availability respects explicit working days and opposing half-day absences", () => {
  const member = {
    workingDays: [1, 2, 3, 4, 5], biweeklyWorkingDays: [2], isBiweekly: true,
    scheduleAnchorDate: "2026-06-08", holidays: [], dayOverrides: {
      "2026-06-15": "working",
      "2026-06-16": { status: "leave", period: "morning" },
      "2026-06-17": { status: "study", period: "afternoon" },
    },
  };
  const holidays = getPublicHolidays(2026);
  assert.equal(memberWorksOnDate(member, "2026-06-01"), false);
  assert.equal(memberWorksOnDate(member, "2026-06-08"), true);
  assert.equal(availablePeriods(member, "2026-06-15", holidays), 3);
  assert.equal(availablePeriods(member, "2026-06-16", holidays), 2);
  assert.equal(availablePeriods(member, "2026-06-17", holidays), 1);
  assert.equal(availablePeriods(member, "2026-04-27", holidays), 0);
});
