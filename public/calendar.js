export function memberWorksOnDate(member, date) {
  const day = new Date(`${date}T00:00:00Z`);
  if (!member.isBiweekly) return member.workingDays.includes(day.getUTCDay());
  const anchor = new Date(`${member.scheduleAnchorDate}T00:00:00Z`);
  const weeksFromAnchor = Math.floor((day - anchor) / (7 * 86_400_000));
  const weekInCycle = ((weeksFromAnchor % 2) + 2) % 2;
  const workingDays = weekInCycle === 0 ? member.workingDays : member.biweeklyWorkingDays;
  return workingDays.includes(day.getUTCDay());
}

export function getPublicHolidays(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  const utcDate = (monthNumber, dateNumber) => {
    const date = new Date(0);
    date.setUTCFullYear(year, monthNumber - 1, dateNumber);
    return date;
  };
  const easter = utcDate(month, day);
  const offset = (days) => {
    const date = new Date(easter);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const fixed = (monthNumber, dateNumber) =>
    `${String(year).padStart(4, "0")}-${String(monthNumber).padStart(2, "0")}-${String(dateNumber).padStart(2, "0")}`;
  const kingsDayDate = utcDate(4, 27);
  if (kingsDayDate.getUTCDay() === 0) kingsDayDate.setUTCDate(26);

  return new Map([
    [fixed(1, 1), "Nieuwjaarsdag"],
    [offset(-2), "Goede Vrijdag"],
    [offset(0), "Eerste Paasdag"],
    [offset(1), "Tweede Paasdag"],
    [kingsDayDate.toISOString().slice(0, 10), "Koningsdag"],
    [fixed(5, 5), "Bevrijdingsdag"],
    [offset(39), "Hemelvaartsdag"],
    [offset(49), "Eerste Pinksterdag"],
    [offset(50), "Tweede Pinksterdag"],
    [fixed(12, 25), "Eerste Kerstdag"],
    [fixed(12, 26), "Tweede Kerstdag"],
  ]);
}

export function availablePeriods(member, date, holidays) {
  const value = member.dayOverrides?.[date];
  const override = typeof value === "string" ? { status: value, period: "full" } : value;
  if (override) {
    if (override.status === "working") return 3;
    if (override.period === "morning") return 2;
    if (override.period === "afternoon") return 1;
    return 0;
  }
  if (holidays.has(date) || member.holidays.some((holiday) => holiday.startDate <= date && date <= holiday.endDate)) {
    return 0;
  }
  return memberWorksOnDate(member, date) ? 3 : 0;
}
