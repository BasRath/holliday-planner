import { browserLanguage, translate, localizePage } from "./i18n.js";

const defaultLanguage = browserLanguage(navigator.languages?.length ? navigator.languages : [navigator.language]);
let language = defaultLanguage;
const t = (message, values) => translate(message, language, values);
let dayNames;
let shortDayNames;
let locale;
const monthInput = document.querySelector("#calendar-month");
const monthInputs = document.querySelectorAll(".calendar-month-input");
const viewInputs = document.querySelectorAll(".calendar-view-input");
const eventsYearInput = document.querySelector("#events-year");
const eventDatePickers = document.querySelectorAll(".event-date-picker");
let automaticEventEndDate = true;
const errorMessage = document.querySelector("#error-message");
let currentTeam = null;
let currentUser = null;
let calendarView = "weeks";
let registering = false;
let allowRegistration = false;
const invitationToken = new URLSearchParams(location.search).get("invite");
const passwordResetToken = new URLSearchParams(location.search).get("reset");
let dayLabels;
const dayEditor = document.querySelector("#day-editor");
const dayStatusInput = document.querySelector("#day-status");
const dayPeriodInput = document.querySelector("#day-period");
let periodLabels;
let editingDate = null;
let editingMemberId = null;
let editingOtherMember = false;

function applyLanguage(preference) {
  language = preference ?? defaultLanguage;
  locale = language === "nl" ? "nl-NL" : "en-GB";
  localizePage(language);
  dayNames = ["Zondag", "Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag"].map((day) => t(day));
  shortDayNames = ["zo", "ma", "di", "wo", "do", "vr", "za"].map((day) => t(day));
  dayLabels = { working: "", vacation: t("Vakantie"), leave: t("Verlof"), study: t("Studie"), "part-time": t("Parttime") };
  periodLabels = { full: t("Hele dag"), morning: t("Ochtend"), afternoon: t("Middag") };
}

function ownMember() {
  return currentTeam.members.find((member) => member.userId === currentUser.id);
}

function showStatus(message) {
  document.querySelector("#status-message").textContent = message;
}

function showAuth() {
  document.querySelector("#auth").hidden = false;
  document.querySelector("#auth-form").hidden = false;
  document.querySelector("#forgot-password-form").hidden = true;
  registering = Boolean(invitationToken);
  updateAuthForm();
}

function updateAuthForm() {
  document.querySelector("#auth-title").textContent = registering ? t("Account aanmaken") : t("Inloggen");
  document.querySelector("#auth-submit").textContent = registering ? t("Registreren") : t("Inloggen");
  document.querySelector("#auth-toggle").textContent = registering ? t("Ik heb al een account") : t("Account aanmaken");
  document.querySelector("#auth-toggle").hidden = Boolean(invitationToken) || !allowRegistration;
  document.querySelector("#forgot-password").hidden = registering || Boolean(invitationToken);
  document.querySelector("#registration-fields").hidden = !registering;
  document.querySelector("#account-name").required = registering;
  document.querySelector("#account-email").required = registering;
  document.querySelector("#password").autocomplete = registering ? "new-password" : "current-password";
}

function localDateString(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function currentMondayDate() {
  const monday = new Date();
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return localDateString(monday);
}

function memberWorksOnDate(member, date) {
  if (!member.isBiweekly) {
    return member.workingDays.includes(date.getDay());
  }

  const [year, month, day] = localDateString(date).split("-").map(Number);
  const [anchorYear, anchorMonth, anchorDay] = member.scheduleAnchorDate.split("-").map(Number);
  const elapsedDays =
    (Date.UTC(year, month - 1, day) - Date.UTC(anchorYear, anchorMonth - 1, anchorDay)) /
    86_400_000;
  const weeksFromAnchor = Math.floor(elapsedDays / 7);
  const weekInCycle = ((weeksFromAnchor % 2) + 2) % 2;
  const workingDays = weekInCycle === 0 ? member.workingDays : member.biweeklyWorkingDays;
  return workingDays.includes(date.getDay());
}

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = false;
}

function clearError() {
  errorMessage.textContent = "";
  errorMessage.hidden = true;
}

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers: { "content-type": "application/json", "accept-language": language, ...options.headers },
    });
  } catch (error) {
    throw new Error(t("Geen verbinding met de server. Controleer je verbinding en probeer het opnieuw."), { cause: error });
  }
  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.error ?? t("Het verzoek is mislukt (status {status}).", { status: response.status }));
  }
  return body;
}

function setTeam(team) {
  currentTeam = team;
  document.querySelector("#welcome").hidden = true;
  const profilePage = location.pathname === "/profile";
  const eventsPage = location.pathname === "/events";
  document.querySelector("#planner").hidden = profilePage || eventsPage;
  document.querySelector("#profile-page").hidden = !profilePage;
  document.querySelector("#events-page").hidden = !eventsPage;
  document.querySelector("#team-header").hidden = false;
  document.querySelector("#share-wrap").hidden = false;
  document.querySelector("#team-title").textContent = team.name;
  const url = new URL(window.location.href);
  url.searchParams.set("team", team.id);
  url.searchParams.delete("invite");
  window.history.replaceState({}, "", url);
  document.querySelector("#share-link").value = `${location.origin}/?team=${team.id}`;
  for (const [id, path] of [["calendar-link", "/"], ["profile-link", "/profile"], ["events-link", "/events"]]) {
    const link = document.querySelector(`#${id}`);
    link.href = `${path}?team=${team.id}`;
    if (location.pathname === path) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  renderTeam();
}

function getPublicHolidays(year) {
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
  const easter = new Date(Date.UTC(year, month - 1, day));
  const offset = (days) => {
    const date = new Date(easter);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const fixed = (monthNumber, dateNumber) =>
    `${year}-${String(monthNumber).padStart(2, "0")}-${String(dateNumber).padStart(2, "0")}`;
  const kingsDayDate = new Date(Date.UTC(year, 3, 27));
  if (kingsDayDate.getUTCDay() === 0) {
    kingsDayDate.setUTCDate(26);
  }
  const kingsDay = kingsDayDate.toISOString().slice(0, 10);

  return new Map([
    [fixed(1, 1), "Nieuwjaarsdag"],
    [offset(-2), "Goede Vrijdag"],
    [offset(0), "Eerste Paasdag"],
    [offset(1), "Tweede Paasdag"],
    [kingsDay, "Koningsdag"],
    [fixed(5, 5), "Bevrijdingsdag"],
    [offset(39), "Hemelvaartsdag"],
    [offset(49), "Eerste Pinksterdag"],
    [offset(50), "Tweede Pinksterdag"],
    [fixed(12, 25), "Eerste Kerstdag"],
    [fixed(12, 26), "Tweede Kerstdag"],
  ]);
}

function getDutchPublicHoliday(date) {
  const holiday = getPublicHolidays(Number(date.slice(0, 4))).get(date);
  return holiday ? t(holiday) : undefined;
}

function getDayOverride(member, date) {
  const override = member.dayOverrides?.[date];
  return typeof override === "string"
    ? { status: override, period: "full" }
    : override ?? { status: "schedule", period: "full" };
}

function updateDayPeriodField() {
  const supportsHalfDay = ["vacation", "leave", "study"].includes(dayStatusInput.value);
  document.querySelector("#day-period-field").hidden = !supportsHalfDay;
  if (!supportsHalfDay) dayPeriodInput.value = "full";
}

function openDayEditor(member, date) {
  editingDate = date;
  editingMemberId = member.id;
  editingOtherMember = member.userId !== currentUser.id;
  document.querySelector("#day-editor-date").textContent = new Date(`${date}T00:00:00`)
    .toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const override = getDayOverride(member, date);
  dayStatusInput.value = override.status;
  dayPeriodInput.value = override.period;
  updateDayPeriodField();
  const warning = document.querySelector("#day-warning");
  warning.hidden = !editingOtherMember;
  warning.textContent = editingOtherMember
    ? t("Let op: je wijzigt de dagindeling van {name}. Overleg deze wijziging met je teamlid.", { name: member.name })
    : "";
  document.querySelector("#day-confirm-label").hidden = !editingOtherMember;
  document.querySelector("#day-confirm").checked = false;
  document.querySelector("#day-save").disabled = editingOtherMember;
  document.querySelector("#day-error").hidden = true;
  document.querySelector("#day-error").textContent = "";
  dayEditor.showModal();
}

function renderCalendar() {
  const [year, month] = monthInput.value.split("-").map(Number);
  if (!year || !month) {
    return;
  }
  const calendar = document.querySelector("#calendar");
  calendar.replaceChildren();
  const eventsByDate = new Map();

  const daysInMonth = new Date(year, month, 0).getDate();
  const today = localDateString(new Date());
  const firstDate = new Date(year, month - 1, 1);
  const mondayOffset = (firstDate.getDay() + 6) % 7;
  const weekStart = calendarView === "month"
    ? new Date(year, month - 1, 1 - mondayOffset)
    : new Date(`${currentMondayDate()}T00:00:00`);
  const lastDate = calendarView === "year"
    ? new Date(new Date().getFullYear(), 11, 31)
    : new Date(year, month - 1, daysInMonth);
  const weekEnd = new Date(lastDate);
  weekEnd.setDate(weekEnd.getDate() + ((7 - ((weekEnd.getDay() + 6) % 7) - 1) % 7));
  if (calendarView === "weeks") {
    weekEnd.setTime(weekStart.getTime());
    weekEnd.setDate(weekEnd.getDate() + 41);
  }
  for (const date = new Date(weekStart); date <= weekEnd; date.setDate(date.getDate() + 1)) {
    const dateString = localDateString(date);
    const names = (currentTeam?.events ?? [])
      .filter((event) => event.date <= dateString && event.endDate >= dateString)
      .map((event) => event.name);
    if (names.length) eventsByDate.set(dateString, names);
  }

  for (const week = new Date(weekStart); week <= weekEnd; week.setDate(week.getDate() + 7)) {
    const table = document.createElement("table");
    table.className = "week-table";
    const thead = table.createTHead();
    const headerRow = thead.insertRow();
    const memberHeading = document.createElement("th");
    memberHeading.scope = "col";
    memberHeading.className = "member-column-heading";
    memberHeading.textContent = t("Teamlid");
    headerRow.append(memberHeading);

    const dates = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(week);
      date.setDate(date.getDate() + index);
      return date;
    });
    const caption = table.createCaption();
    caption.className = "week-caption";
    const formatDate = (date) =>
      date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
    caption.textContent = `${formatDate(dates[0])} - ${formatDate(dates[6])}`;
    for (const date of dates) {
      const dateString = localDateString(date);
      const heading = document.createElement("th");
      heading.scope = "col";
      heading.className = "calendar-day-header";
      heading.dataset.date = dateString;
      if (date.getDay() === 0 || date.getDay() === 6) {
        heading.classList.add("weekend");
      }
      if (dateString === today) {
        heading.classList.add("today");
      }
      const dateLabel = document.createElement("span");
      dateLabel.className = "day-header-date";
      dateLabel.textContent = `${shortDayNames[date.getDay()]} ${date.getDate()}`;
      heading.append(dateLabel);
      const publicHoliday = getDutchPublicHoliday(dateString);
      if (publicHoliday) {
        heading.classList.add("public-holiday");
        const holidayLabel = document.createElement("span");
        holidayLabel.className = "public-holiday-name";
        holidayLabel.textContent = publicHoliday;
        heading.append(holidayLabel);
      }
      const eventNames = eventsByDate.get(dateString);
      if (eventNames) {
        heading.classList.add("team-event");
        const eventLabel = document.createElement("span");
        eventLabel.className = "public-holiday-name";
        eventLabel.textContent = eventNames.join(", ");
        heading.append(eventLabel);
      }
      headerRow.append(heading);
    }

    const body = table.createTBody();
    for (const member of currentTeam?.members ?? []) {
      const row = body.insertRow();
      row.dataset.memberName = member.name;
      row.dataset.memberId = member.id;
      const memberHeading = document.createElement("th");
      memberHeading.scope = "row";
      memberHeading.className = "member-name";
      memberHeading.textContent = member.name;
      row.append(memberHeading);

      for (const date of dates) {
        const dateString = localDateString(date);
        const cell = row.insertCell();
        cell.className = "member-day";
        cell.dataset.date = dateString;
        if (date.getDay() === 0 || date.getDay() === 6) {
          cell.classList.add("weekend");
        }
        const publicHoliday = getDutchPublicHoliday(dateString);
        const eventNames = eventsByDate.get(dateString);
        if (publicHoliday || eventNames) {
          cell.classList.add(publicHoliday ? "public-holiday" : "team-event");
          cell.textContent = publicHoliday ? t("Feestdag") : t("Evenement");
          cell.title = publicHoliday ?? eventNames.join(", ");
        } else if (!cell.classList.contains("weekend") && !memberWorksOnDate(member, date)) {
          cell.classList.add("non-working-day");
          cell.textContent = t("Parttime");
        }

        if (member.holidays.some((holiday) => dateString >= holiday.startDate && dateString <= holiday.endDate)) {
          cell.classList.remove("non-working-day", "public-holiday", "team-event");
          cell.classList.add("team-holiday");
          cell.textContent = t("Vakantie");
        }

        const override = getDayOverride(member, dateString);
        if (override.status !== "schedule") {
          cell.classList.remove("non-working-day", "public-holiday", "team-holiday", "team-event");
          cell.classList.add("day-override", `day-${override.status}`);
          if (override.period !== "full") cell.classList.add(`day-${override.period}`);
          cell.textContent = dayLabels[override.status];
          cell.removeAttribute("title");
        }
        const button = document.createElement("button");
        button.type = "button";
        button.className = "day-button";
        button.textContent = cell.textContent;
        const periodLabel = override.period !== "full" ? ` (${periodLabels[override.period]})` : "";
        button.setAttribute("aria-label", t("Wijzig {name}, {date}: {status}{period}", {
          name: member.name, date: dateString, status: cell.textContent || t("werkdag"), period: periodLabel,
        }));
        cell.classList.add("interactive-day", member.userId === currentUser.id ? "editable-day" : "editable-other-day");
        cell.replaceChildren(button);
        cell.addEventListener("click", () => openDayEditor(member, dateString));
      }
    }

    if (!currentTeam?.members.length) {
      const row = body.insertRow();
      const emptyState = row.insertCell();
      emptyState.colSpan = 8;
      emptyState.className = "empty-calendar";
      emptyState.textContent = t("Voeg teamleden toe om de beschikbaarheid te zien.");
    }
    const weekSection = document.createElement("div");
    weekSection.className = "calendar-week";
    weekSection.dataset.weekStart = localDateString(week);
    weekSection.append(table);
    calendar.append(weekSection);
  }
}

function renderMember(member) {
  const card = document.createElement("article");
  card.className = "member-card";
  card.dataset.testid = `member-${member.name}`;
  const heading = document.createElement("h3");
  heading.textContent = member.name;
  card.append(heading);

  const form = document.createElement("form");
  form.className = "schedule-form";
  const toggleLabel = document.createElement("label");
  toggleLabel.className = "schedule-toggle";
  const biweeklyToggle = document.createElement("input");
  biweeklyToggle.type = "checkbox";
  biweeklyToggle.checked = member.isBiweekly;
  toggleLabel.append(biweeklyToggle, document.createTextNode(t("Tweewekelijkse planning")));
  form.append(toggleLabel);

  function makeWorkingDaysFieldset(legendText, selectedDays) {
    const fieldset = document.createElement("fieldset");
    fieldset.className = "working-days";
    const legend = document.createElement("legend");
    legend.textContent = legendText;
    fieldset.append(legend);
    for (let day = 1; day <= 5; day += 1) {
      const label = document.createElement("label");
      label.className = "day-option";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = String(day);
      checkbox.checked = selectedDays.includes(day);
      label.append(checkbox, document.createTextNode(dayNames[day]));
      fieldset.append(label);
    }
    return { fieldset, legend };
  }

  const weekOneFieldset = makeWorkingDaysFieldset(
    member.isBiweekly ? t("Week 1") : t("Werkdagen"),
    member.workingDays,
  );
  const weekTwoFieldset = makeWorkingDaysFieldset(t("Week 2"), member.biweeklyWorkingDays);
  weekTwoFieldset.fieldset.hidden = !member.isBiweekly;
  const anchorNote = document.createElement("p");
  anchorNote.className = "schedule-anchor-note";
  anchorNote.hidden = !member.isBiweekly;
  function updateScheduleMode() {
    weekOneFieldset.legend.textContent = biweeklyToggle.checked ? t("Week 1") : t("Werkdagen");
    weekTwoFieldset.fieldset.hidden = !biweeklyToggle.checked;
    anchorNote.textContent = t("Week 1 begint op maandag {date}.", { date: member.scheduleAnchorDate ?? currentMondayDate() });
    anchorNote.hidden = !biweeklyToggle.checked;
  }
  biweeklyToggle.addEventListener("change", updateScheduleMode);
  updateScheduleMode();
  form.append(anchorNote, weekOneFieldset.fieldset, weekTwoFieldset.fieldset);

  const saveButton = document.createElement("button");
  saveButton.className = "button button-quiet member-save";
  saveButton.type = "submit";
  saveButton.textContent = t("Werkschema opslaan voor {name}", { name: member.name });
  form.append(saveButton);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearError();
    const readWorkingDays = (fieldset) =>
      Array.from(fieldset.querySelectorAll("input:checked"), (input) => Number(input.value));
    const isBiweekly = biweeklyToggle.checked;
    try {
      await api(`/api/teams/${currentTeam.id}/members/${member.id}/schedule`, {
        method: "PATCH",
        body: JSON.stringify({
          workingDays: readWorkingDays(weekOneFieldset.fieldset),
          biweeklyWorkingDays: readWorkingDays(weekTwoFieldset.fieldset),
          isBiweekly,
          scheduleAnchorDate: isBiweekly
            ? member.scheduleAnchorDate ?? currentMondayDate()
            : null,
        }),
      });
      await refreshTeam();
      showStatus(t("Werkschema opgeslagen."));
    } catch (error) {
      showError(error.message);
    }
  });
  card.append(form);

  const workingDays = member.workingDays.map((day) => dayNames[day]);
  const summary = document.createElement("p");
  summary.className = "schedule-summary";
  summary.dataset.testid = `member-schedule-${member.name}`;
  const formatDays = (days) =>
    days.length ? days.map((day) => dayNames[day]).join(", ") : t("Geen werkdagen");
  if (member.isBiweekly) {
    summary.textContent = `Week 1: ${formatDays(member.workingDays)} · Week 2: ${formatDays(
      member.biweeklyWorkingDays,
    )}`;
  } else {
    const nonWorkingDays = dayNames
      .slice(1, 6)
      .filter((_, index) => !member.workingDays.includes(index + 1));
    summary.textContent = `${workingDays.length ? workingDays.join(", ") : t("Geen werkdagen")} · ${
      nonWorkingDays.length ? t("{days} vrij", { days: nonWorkingDays.join(t(" en ")) }) : t("Geen vrije werkdagen")
    }`;
  }
  card.append(summary);
  return card;
}

function renderTeam() {
  if (location.pathname === "/profile") {
    const member = ownMember();
    document.querySelector("#profile-name").value = member.name;
    document.querySelector("#profile-language").value = currentUser.language ?? "auto";
    document.querySelector("#profile-schedule").replaceChildren(renderMember(member));
  } else if (location.pathname === "/events") {
    renderEvents();
  } else {
    renderCalendar();
  }
}

function clearEventDatePicker(picker) {
  picker.querySelector("[data-date-day]").value = "";
  picker.querySelector("[data-date-month]").value = "";
  picker.querySelector("[data-date-value]").value = "";
}

function renderEventDatePicker(picker, year) {
  const yearInput = picker.querySelector("[data-date-year]");
  if (yearInput.value !== year) clearEventDatePicker(picker);
  yearInput.value = year;
  const monthInput = picker.querySelector("[data-date-month]");
  const dayInput = picker.querySelector("[data-date-day]");
  const month = monthInput.value;
  const day = dayInput.value;
  if (monthInput.dataset.locale !== locale) {
    const months = Array.from({ length: 12 }, (_, index) => new Option(
      new Date(2024, index, 1).toLocaleDateString(locale, { month: "long" }),
      String(index + 1),
    ));
    monthInput.replaceChildren(new Option(t("Maand"), ""), ...months);
    monthInput.value = month;
    monthInput.dataset.locale = locale;
  }
  const lastDay = new Date(0);
  lastDay.setUTCFullYear(Number(year), Number(month), 0);
  const days = month ? lastDay.getUTCDate() : 31;
  if (dayInput.options.length !== days + 1 || dayInput.options[0].text !== t("Dag")) {
    dayInput.replaceChildren(new Option(t("Dag"), ""), ...Array.from(
      { length: days }, (_, index) => new Option(String(index + 1), String(index + 1)),
    ));
    dayInput.value = Number(day) <= days ? day : "";
  }
  picker.querySelector("[data-date-value]").value = month && dayInput.value
    ? `${year}-${month.padStart(2, "0")}-${dayInput.value.padStart(2, "0")}`
    : "";
}

function validateEventDates() {
  const start = document.querySelector("#event-date").value;
  const end = document.querySelector("#event-end-date").value;
  document.querySelector("#event-end-date-picker [data-date-day]").setCustomValidity(
    start && end && end < start ? t("De einddatum mag niet voor de begindatum liggen.") : "",
  );
}

function renderEvents() {
  if (!eventsYearInput.checkValidity()) {
    showError(t("Kies een geldig jaar tussen 1 en 9999."));
    return;
  }
  const year = String(Number(eventsYearInput.value)).padStart(4, "0");
  if (document.querySelector("#event-date-picker [data-date-year]").value !== year) {
    automaticEventEndDate = true;
  }
  for (const picker of eventDatePickers) renderEventDatePicker(picker, year);
  validateEventDates();
  const events = currentTeam.events.filter((event) => event.date <= `${year}-12-31` && event.endDate >= `${year}-01-01`)
    .sort((left, right) => left.date.localeCompare(right.date) || left.name.localeCompare(right.name, language));
  const list = document.querySelector("#events-list");
  list.replaceChildren();
  document.querySelector("#events-empty").hidden = events.length > 0;
  for (const event of events) {
    const item = document.createElement("li");
    item.dataset.date = event.date;
    const description = document.createElement("div");
    const dates = document.createElement("div");
    dates.className = "event-dates";
    for (const value of event.date === event.endDate ? [event.date] : [event.date, event.endDate]) {
      if (dates.childElementCount) dates.append(" - ");
      const date = document.createElement("time");
      date.dateTime = value;
      date.textContent = new Date(`${value}T00:00:00`).toLocaleDateString(locale, {
        day: "numeric", month: "long", year: "numeric",
      });
      dates.append(date);
    }
    const name = document.createElement("strong");
    name.className = "event-name";
    name.textContent = event.name;
    description.append(dates, name);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "button button-quiet";
    remove.textContent = t("Verwijderen");
    remove.setAttribute("aria-label", t("Verwijder evenement {name}", { name: event.name }));
    remove.addEventListener("click", async () => {
      clearError();
      showStatus("");
      remove.disabled = true;
      try {
        await api(`/api/teams/${currentTeam.id}/events/${event.id}`, { method: "DELETE", body: "{}" });
        await refreshTeam();
        showStatus(t("Evenement verwijderd."));
      } catch (error) {
        showError(error.message);
      } finally {
        remove.disabled = false;
      }
    });
    item.append(description, remove);
    list.append(item);
  }
}

async function refreshTeam() {
  currentTeam = await api(`/api/teams/${currentTeam.id}`);
  renderTeam();
}

document.querySelector("#create-team-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const name = document.querySelector("#team-name").value;
  try {
    const team = await api("/api/teams", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    setTeam(team);
  } catch (error) {
    showError(error.message);
  }
});

document.querySelector("#invite-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const input = document.querySelector("#invite-email");
  try {
    await api(`/api/teams/${currentTeam.id}/invitations`, {
      method: "POST",
      body: JSON.stringify({ email: input.value }),
    });
    input.value = "";
    showStatus(t("Uitnodiging per e-mail verstuurd."));
  } catch (error) {
    showError(error.message);
  }
});

document.querySelector("#holiday-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const startDate = document.querySelector("#holiday-start").value;
  try {
    await api(`/api/teams/${currentTeam.id}/holidays`, {
      method: "POST",
      body: JSON.stringify({
        memberId: ownMember().id,
        startDate,
        endDate: document.querySelector("#holiday-end").value,
      }),
    });
    setCalendarMonth(startDate.slice(0, 7));
    setCalendarView("month");
    await refreshTeam();
  } catch (error) {
    showError(error.message);
  }
});

function setCalendarMonth(month) {
  for (const input of monthInputs) input.value = month;
}

function setCalendarView(view) {
  calendarView = view;
  for (const input of viewInputs) input.value = view;
}

setCalendarMonth(localDateString(new Date()).slice(0, 7));
eventsYearInput.value = String(new Date().getFullYear());
eventsYearInput.addEventListener("change", () => {
  clearError();
  renderEvents();
});
for (const picker of eventDatePickers) {
  for (const input of picker.querySelectorAll("select")) {
    input.addEventListener("change", () => {
      const year = picker.querySelector("[data-date-year]").value;
      if (picker.id === "event-end-date-picker") automaticEventEndDate = false;
      renderEventDatePicker(picker, year);
      const start = document.querySelector("#event-date").value;
      const endPicker = document.querySelector("#event-end-date-picker");
      if (picker.id === "event-date-picker" && automaticEventEndDate) {
        if (start) {
          endPicker.querySelector("[data-date-month]").value = picker.querySelector("[data-date-month]").value;
          renderEventDatePicker(endPicker, year);
          endPicker.querySelector("[data-date-day]").value = picker.querySelector("[data-date-day]").value;
        } else {
          clearEventDatePicker(endPicker);
        }
        renderEventDatePicker(endPicker, year);
      }
      validateEventDates();
    });
  }
}
document.querySelector("#event-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  showStatus("");
  const save = document.querySelector("#event-add");
  save.disabled = true;
  try {
    await api(`/api/teams/${currentTeam.id}/events`, { method: "POST", body: JSON.stringify({
      name: document.querySelector("#event-name").value,
      date: document.querySelector("#event-date").value,
      endDate: document.querySelector("#event-end-date").value,
    }) });
    await refreshTeam();
    document.querySelector("#event-name").value = "";
    automaticEventEndDate = true;
    for (const picker of eventDatePickers) {
      clearEventDatePicker(picker);
      renderEventDatePicker(picker, picker.querySelector("[data-date-year]").value);
    }
    validateEventDates();
    showStatus(t("Evenement toegevoegd."));
  } catch (error) {
    showError(error.message);
  } finally {
    save.disabled = false;
  }
});
for (const input of monthInputs) {
  input.addEventListener("input", () => {
    setCalendarMonth(input.value);
    setCalendarView("month");
    renderCalendar();
  });
}
for (const input of viewInputs) {
  input.addEventListener("change", () => {
    clearError();
    setCalendarView(input.value);
    if (calendarView !== "month") {
      setCalendarMonth(localDateString(new Date()).slice(0, 7));
    }
    renderCalendar();
  });
}
function changeCalendarMonth(offset) {
  const [year, month] = monthInput.value.split("-").map(Number);
  if (!year || !month) {
    showError(t("Kies eerst een geldige kalendermaand."));
    return;
  }
  clearError();
  setCalendarMonth(localDateString(new Date(year, month - 1 + offset, 1)).slice(0, 7));
  setCalendarView("month");
  renderCalendar();
}
for (const button of document.querySelectorAll("[data-calendar-offset]")) {
  button.addEventListener("click", () => changeCalendarMonth(Number(button.dataset.calendarOffset)));
}
for (const button of document.querySelectorAll("[data-calendar-current]")) {
  button.addEventListener("click", () => {
    setCalendarView("weeks");
    setCalendarMonth(localDateString(new Date()).slice(0, 7));
    renderCalendar();
  });
}
document.querySelector("#copy-link").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(document.querySelector("#share-link").value);
    document.querySelector("#copy-link").textContent = t("Gekopieerd");
  } catch (error) {
    showError(t("De teamlink kon niet worden gekopieerd. Selecteer de link en kopieer deze handmatig."));
  }
});

document.querySelector("#profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  try {
    const preference = document.querySelector("#profile-language").value;
    const result = await api(`/api/teams/${currentTeam.id}/profile`, { method: "PATCH",
      body: JSON.stringify({ name: document.querySelector("#profile-name").value, language: preference === "auto" ? null : preference }) });
    currentUser.language = result.language;
    applyLanguage(currentUser.language);
    await refreshTeam();
    showStatus(t("Profiel opgeslagen."));
  } catch (error) { showError(error.message); }
});

document.querySelector("#day-cancel").addEventListener("click", () => dayEditor.close());
dayStatusInput.addEventListener("change", updateDayPeriodField);
document.querySelector("#day-confirm").addEventListener("change", () => {
  document.querySelector("#day-save").disabled =
    editingOtherMember && !document.querySelector("#day-confirm").checked;
});
document.querySelector("#day-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const saveButton = document.querySelector("#day-save");
  const errorMessage = document.querySelector("#day-error");
  if (editingOtherMember && !document.querySelector("#day-confirm").checked) {
    errorMessage.textContent = t("Bevestig eerst dat je de dag van een ander teamlid wilt wijzigen.");
    errorMessage.hidden = false;
    return;
  }
  saveButton.disabled = true;
  errorMessage.hidden = true;
  try {
    await api(`/api/teams/${currentTeam.id}/members/${editingMemberId}/days/${editingDate}`, {
      method: "PATCH",
      body: JSON.stringify({
        status: dayStatusInput.value,
        period: dayPeriodInput.value,
        confirmOtherMember: editingOtherMember && document.querySelector("#day-confirm").checked,
      }),
    });
    await refreshTeam();
    dayEditor.close();
    showStatus(t("Dagindeling opgeslagen."));
    document.querySelector(`tr[data-member-id="${editingMemberId}"] [data-date="${editingDate}"] .day-button`)?.focus();
  } catch (error) {
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
  } finally {
    saveButton.disabled = editingOtherMember && !document.querySelector("#day-confirm").checked;
  }
});

document.querySelector("#auth-toggle").addEventListener("click", () => {
  if (!allowRegistration) {
    showError(t("Publieke accountregistratie is uitgeschakeld. Gebruik een geldige uitnodiging om een account aan te maken."));
    return;
  }
  registering = !registering;
  updateAuthForm();
});
document.querySelector("#forgot-password").addEventListener("click", () => {
  clearError();
  showStatus("");
  document.querySelector("#auth-title").textContent = t("Wachtwoord vergeten");
  for (const id of ["auth-form", "auth-toggle", "forgot-password"]) document.querySelector(`#${id}`).hidden = true;
  document.querySelector("#forgot-password-form").hidden = false;
  document.querySelector("#reset-email").focus();
});
document.querySelector("#forgot-password-back").addEventListener("click", () => {
  clearError();
  showStatus("");
  showAuth();
});
document.querySelector("#forgot-password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  showStatus("");
  const button = document.querySelector("#send-reset-link");
  button.disabled = true;
  try {
    const result = await api("/api/forgot-password", { method: "POST",
      body: JSON.stringify({ email: document.querySelector("#reset-email").value }) });
    showStatus(result.message);
  } catch (error) {
    showError(error.message);
  } finally {
    button.disabled = false;
  }
});
document.querySelector("#password-reset-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const password = document.querySelector("#new-password").value;
  if (password !== document.querySelector("#confirm-new-password").value) {
    showError(t("De wachtwoorden komen niet overeen."));
    return;
  }
  const button = document.querySelector("#save-new-password");
  button.disabled = true;
  try {
    await api("/api/password-reset", { method: "POST", body: JSON.stringify({ token: passwordResetToken, password }) });
    window.history.replaceState({}, "", "/");
    document.querySelector("#new-password").value = "";
    document.querySelector("#confirm-new-password").value = "";
    document.querySelector("#password-reset").hidden = true;
    showAuth();
    showStatus(t("Je wachtwoord is gewijzigd. Log in met je nieuwe wachtwoord."));
  } catch (error) {
    showError(error.message);
  } finally {
    button.disabled = false;
  }
});
document.querySelector("#auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  try {
    const result = await api(registering ? "/api/register" : "/api/login", { method: "POST", body: JSON.stringify({
      username: document.querySelector("#username").value,
      password: document.querySelector("#password").value,
      email: document.querySelector("#account-email").value,
      name: document.querySelector("#account-name").value,
      invite: invitationToken,
    }) });
    if (result.teamId) location.href = `/?team=${result.teamId}`;
    else await loadAccount();
  } catch (error) { showError(error.message); }
});
document.querySelector("#sign-out").addEventListener("click", async () => {
  try { await api("/api/logout", { method: "POST", body: "{}" }); location.href = "/"; }
  catch (error) { showError(error.message); }
});

async function loadAccount() {
  let response;
  try {
    response = await fetch("/api/me");
  } catch (error) {
    throw new Error(t("Geen verbinding met de server. Controleer je verbinding en probeer het opnieuw."), { cause: error });
  }
  if (response.status === 401) { showAuth(); return; }
  if (!response.ok) throw new Error(t("Je account kon niet worden geladen. Probeer het opnieuw."));
  const { user, teams } = await response.json();
  currentUser = user;
  applyLanguage(currentUser.language);
  document.querySelector("#auth").hidden = true;
  document.querySelector("#account-nav").hidden = false;
  const teamId = new URLSearchParams(location.search).get("team") ?? teams[0]?.id;
  if (teamId) {
    setTeam(await api(`/api/teams/${encodeURIComponent(teamId)}`));
  } else {
    document.querySelector("#welcome").hidden = false;
  }
}

async function initialize() {
  applyLanguage(null);
  ({ allowRegistration } = await api("/api/config"));
  if (passwordResetToken) {
    document.querySelector("#password-reset").hidden = false;
  } else if (invitationToken) {
    const invitation = await api(`/api/invitation?token=${encodeURIComponent(invitationToken)}`);
    showAuth();
    document.querySelector("#invite-description").textContent = t("Word lid van {name}", { name: invitation.teamName });
    document.querySelector("#account-email").value = invitation.email;
    document.querySelector("#account-email").readOnly = true;
  } else {
    await loadAccount();
  }
}
initialize().catch((error) => showError(error.message));
