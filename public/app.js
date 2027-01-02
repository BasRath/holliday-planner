import { browserLanguage, translate, localizePage } from "./i18n.js";
import { getPublicHolidays, memberWorksOnDate } from "./calendar.js";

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
let currentTeams = [];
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
let calendarRenderSequence = 0;
let teamRenderSequence = 0;
let pageNavigationSequence = 0;
let pageNavigationPending = false;

function applyLanguage(preference) {
  language = preference ?? defaultLanguage;
  locale = language === "nl" ? "nl-NL" : "en-GB";
  localizePage(language);
  document.querySelector("#leave-confirm").textContent = t(
    document.querySelector("#delete-account").checked ? "Account definitief verwijderen" : "Definitief verlaten",
  );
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
  document.querySelector("#invite-accept").hidden = true;
  document.querySelector("#auth-form").hidden = false;
  document.querySelector("#forgot-password-form").hidden = true;
  registering = Boolean(invitationToken);
  updateAuthForm();
}

function updateAuthForm() {
  document.querySelector("#auth-title").textContent = registering ? t("Account aanmaken") : t("Inloggen");
  document.querySelector("#auth-submit").textContent = registering ? t("Registreren") : t("Inloggen");
  document.querySelector("#auth-toggle").textContent = registering ? t("Ik heb al een account") : t("Account aanmaken");
  document.querySelector("#auth-toggle").hidden = !invitationToken && !allowRegistration;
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
    const error = new Error(body.error ?? t("Het verzoek is mislukt (status {status}).", { status: response.status }));
    error.status = response.status;
    throw error;
  }
  return body;
}

async function loadSchoolHolidays(panel) {
  const sequence = Number(panel.dataset.requestSequence ?? 0) + 1;
  panel.dataset.requestSequence = sequence;
  const loading = panel.querySelector(".school-holidays-loading");
  const warning = panel.querySelector(".school-holidays-warning");
  const errorMessage = panel.querySelector(".school-holidays-error");
  const retry = panel.querySelector(".school-holidays-retry");
  const results = panel.querySelector(".school-holidays-results");
  loading.hidden = false;
  warning.hidden = true;
  errorMessage.hidden = true;
  retry.hidden = true;
  results.replaceChildren();
  try {
    const result = await api(`/api/school-holidays?from=${encodeURIComponent(localDateString(new Date()))}`);
    if (Number(panel.dataset.requestSequence) !== sequence) return;
    const preference = location.pathname === "/events" ? "all" : currentUser.schoolHolidayRegion;
    const holidays = result.holidays.filter((holiday) => preference === "all" || holiday.region === preference);
    const labels = { north: "Regio Noord", central: "Regio Midden", south: "Regio Zuid" };
    const regions = preference === "all" ? Object.keys(labels) : [preference];
    const groups = new Map();
    for (const holiday of holidays) {
      const key = `${holiday.schoolYear}:${holiday.name}`;
      if (!groups.has(key)) groups.set(key, { name: holiday.name, schoolYear: holiday.schoolYear, regions: new Map() });
      groups.get(key).regions.set(holiday.region, holiday);
    }
    if (groups.size) {
      const scroller = document.createElement("div");
      scroller.className = "school-holidays-table-wrap";
      scroller.tabIndex = 0;
      scroller.setAttribute("role", "region");
      scroller.setAttribute("aria-label", t("Schoolvakanties"));
      const table = document.createElement("table");
      table.className = "school-holidays-table";
      if (regions.length > 1) table.classList.add("multiple-regions");
      const head = table.createTHead().insertRow();
      for (const label of ["Schoolvakantie", ...regions.map((region) => labels[region])]) {
        const heading = document.createElement("th");
        heading.scope = "col";
        heading.textContent = t(label);
        head.append(heading);
      }
      const body = table.createTBody();
      const formatter = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
      let hasOutsidePeriod = false;
      for (const group of groups.values()) {
        const row = body.insertRow();
        const heading = document.createElement("th");
        heading.scope = "row";
        heading.textContent = `${t(group.name)} ${group.schoolYear}`;
        row.append(heading);
        for (const region of regions) {
          const cell = row.insertCell();
          const holiday = group.regions.get(region);
          if (holiday) {
            cell.textContent = formatter.formatRange(new Date(`${holiday.startDate}T00:00:00`),
              new Date(`${holiday.endDate}T00:00:00`));
          } else {
            cell.textContent = "—";
            cell.setAttribute("aria-label", t("Buiten deze periode"));
            hasOutsidePeriod = true;
          }
        }
      }
      scroller.append(table);
      results.append(scroller);
      if (hasOutsidePeriod) {
        const legend = document.createElement("p");
        legend.textContent = `— = ${t("Buiten deze periode")}`;
        results.append(legend);
      }
    }
    warning.hidden = result.missingYears.length === 0;
    if (!holidays.length && !result.missingYears.length) {
      const message = document.createElement("p");
      message.textContent = t("Geen schoolvakanties in deze periode.");
      results.append(message);
    }
  } catch (error) {
    if (Number(panel.dataset.requestSequence) !== sequence) return;
    results.replaceChildren();
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
    retry.hidden = false;
  } finally {
    if (Number(panel.dataset.requestSequence) === sequence) loading.hidden = true;
  }
}

for (const panel of document.querySelectorAll(".school-holidays")) {
  panel.addEventListener("toggle", () => { if (panel.open) void loadSchoolHolidays(panel); });
  panel.querySelector(".school-holidays-retry").addEventListener("click", () => { void loadSchoolHolidays(panel); });
}

async function setTeam(team) {
  const sequence = ++teamRenderSequence;
  currentTeam = team;
  document.querySelector("#welcome").hidden = true;
  const profilePage = location.pathname === "/profile";
  const eventsPage = location.pathname === "/events";
  document.querySelector("#planner").hidden = profilePage || eventsPage;
  document.querySelector("#profile-page").hidden = !profilePage;
  document.querySelector("#events-page").hidden = !eventsPage;
  document.querySelector("#team-header").hidden = false;
  document.querySelector("#team-title").textContent = team.name;
  const switcher = document.querySelector("#team-switch");
  switcher.replaceChildren(...currentTeams.map((item) => new Option(item.name, item.id)));
  switcher.value = team.id;
  document.querySelector("#team-switch-wrap").hidden = currentTeams.length < 2;
  const url = new URL(window.location.href);
  url.searchParams.set("team", team.id);
  url.searchParams.delete("invite");
  url.searchParams.delete("calendarView");
  url.searchParams.delete("calendarMonth");
  window.history.replaceState({}, "", url);
  for (const [id, path] of [["calendar-link", "/"], ["profile-link", "/profile"], ["events-link", "/events"]]) {
    const link = document.querySelector(`#${id}`);
    link.href = `${path}?team=${team.id}`;
    if (location.pathname === path) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  renderTeam();
  if (profilePage) {
    const settings = await api(`/api/teams/${encodeURIComponent(team.id)}/calendar-settings`);
    if (sequence === teamRenderSequence) document.querySelector("#calendar-sharing").value = settings.mode;
  }
}

async function navigateTeamPage(url, push, focus = push) {
  const sequence = ++pageNavigationSequence;
  pageNavigationPending = true;
  const teamId = url.searchParams.get("team") ?? currentTeam.id;
  clearError();
  showStatus("");
  try {
    const [account, team] = await Promise.all([
      api("/api/me"),
      api(`/api/teams/${encodeURIComponent(teamId)}`),
    ]);
    if (sequence !== pageNavigationSequence) return;
    pageNavigationPending = false;
    if (push) window.history.pushState({}, "", url);
    currentUser = account.user;
    currentTeams = account.teams;
    if (language !== (currentUser.language ?? defaultLanguage)) applyLanguage(currentUser.language);
    for (const panel of document.querySelectorAll(".school-holidays[open]")) panel.open = false;
    const render = setTeam(team);
    if (focus) {
      window.scrollTo(0, 0);
      const main = document.querySelector("main");
      main.tabIndex = -1;
      main.focus({ preventScroll: true });
    }
    await render;
  } catch (error) {
    if (sequence !== pageNavigationSequence) return;
    pageNavigationPending = false;
    if (error.status === 401) window.location.assign(url.href);
    else showError(error.message);
  }
}

for (const link of document.querySelectorAll("#calendar-link, #profile-link, #events-link, .brand")) {
  link.addEventListener("click", (event) => {
    if (!currentTeam || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(link.href);
    url.searchParams.set("team", currentTeam.id);
    event.preventDefault();
    const sameLocation = url.pathname === location.pathname &&
      url.searchParams.get("team") === new URLSearchParams(location.search).get("team");
    const activePath = document.querySelector('#account-nav a[aria-current="page"]')?.pathname;
    if (sameLocation && activePath === url.pathname) {
      if (pageNavigationPending) {
        pageNavigationSequence += 1;
        pageNavigationPending = false;
      }
      return;
    }
    void navigateTeamPage(url, !sameLocation, true);
  });
}

window.addEventListener("popstate", () => {
  if (!currentTeam || !["/", "/profile", "/events"].includes(location.pathname)) {
    window.location.reload();
    return;
  }
  void navigateTeamPage(new URL(location.href), false);
});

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
    ? `${t("Let op: je wijzigt de dagindeling van {name}. Overleg deze wijziging met je teamlid.", { name: member.name })} ${t("Deze wijziging kan ook zichtbaar zijn in andere teams van dit teamlid.")}`
    : "";
  document.querySelector("#day-confirm-label").hidden = !editingOtherMember;
  document.querySelector("#day-confirm").checked = false;
  document.querySelector("#day-save").disabled = editingOtherMember;
  document.querySelector("#day-error").hidden = true;
  document.querySelector("#day-error").textContent = "";
  dayEditor.showModal();
}

async function loadExternalEvents(sequence, start, end) {
  const calendar = document.querySelector("#calendar");
  const errorMessage = document.querySelector("#external-events-error");
  errorMessage.hidden = true;
  calendar.setAttribute("aria-busy", "true");
  try {
    const teamId = currentTeam.id;
    const result = await api(`/api/teams/${encodeURIComponent(teamId)}/external-events?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`);
    if (sequence !== calendarRenderSequence || currentTeam.id !== teamId) return;
    const members = new Map(currentTeam.members.map((member) => [member.id, member]));
    for (const { memberId, date, period } of result.days) {
      const member = members.get(memberId);
      const cell = calendar.querySelector(`tr[data-member-id="${CSS.escape(memberId)}"] td[data-date="${CSS.escape(date)}"]`);
      if (!member || !cell || cell.classList.contains("team-event")) continue;
      const override = getDayOverride(member, date);
      const hasPartialAbsence = override.status !== "schedule" && override.status !== "working" && override.period !== "full";
      const button = cell.querySelector("button");
      cell.dataset.externalEvent = period;
      cell.title = t("Evenement");
      cell.classList.remove("day-working");
      let status;
      if (hasPartialAbsence) {
        cell.classList.add("external-event-with-absence");
        button.textContent = `${dayLabels[override.status]} · ${t("Evenement")}`;
        status = `${dayLabels[override.status]} (${periodLabels[override.period]}), ${t("Evenement")} (${periodLabels[period]})`;
      } else {
        if (period === "full") cell.classList.add("team-event");
        else cell.classList.add(`external-event-${period}`);
        button.textContent = t("Evenement");
        status = `${t("Evenement")}${period === "full" ? "" : ` (${periodLabels[period]})`}`;
      }
      button.setAttribute("aria-label", t("Wijzig {name}, {date}: {status}{period}", {
        name: member.name, date, status, period: "",
      }));
    }
  } catch (error) {
    if (sequence !== calendarRenderSequence) return;
    errorMessage.textContent = `${t("Evenementen uit andere teams konden niet worden geladen.")} ${error.message}`;
    errorMessage.hidden = false;
  } finally {
    if (sequence === calendarRenderSequence) calendar.removeAttribute("aria-busy");
  }
}

function renderCalendar() {
  const sequence = ++calendarRenderSequence;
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
        } else if (!cell.classList.contains("weekend") && !memberWorksOnDate(member, dateString)) {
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
  loadExternalEvents(sequence, localDateString(weekStart), localDateString(weekEnd));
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
    document.querySelector("#profile-school-region").value = currentUser.schoolHolidayRegion;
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

function createTeam(name) {
  return api("/api/teams", { method: "POST", body: JSON.stringify({ name }) });
}

document.querySelector("#create-team-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  const name = document.querySelector("#team-name").value;
  try {
    const team = await createTeam(name);
    currentTeams = (await api("/api/me")).teams;
    await setTeam(await api(`/api/teams/${team.id}`));
  } catch (error) {
    showError(error.message);
  }
});

const newTeamDialog = document.querySelector("#new-team-dialog");
const newTeamForm = document.querySelector("#new-team-form");
const newTeamConfirm = document.querySelector("#new-team-confirm");
const newTeamCancel = document.querySelector("#new-team-cancel");
const newTeamError = document.querySelector("#new-team-error");
document.querySelector("#new-team").addEventListener("click", () => {
  newTeamForm.reset();
  newTeamError.hidden = true;
  newTeamDialog.showModal();
});
newTeamCancel.addEventListener("click", () => newTeamDialog.close());
newTeamDialog.addEventListener("cancel", (event) => {
  if (newTeamConfirm.disabled) event.preventDefault();
});
newTeamForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (newTeamConfirm.disabled) return;
  newTeamConfirm.disabled = true;
  newTeamCancel.disabled = true;
  newTeamError.hidden = true;
  try {
    const team = await createTeam(document.querySelector("#new-team-name").value);
    location.href = `/?team=${encodeURIComponent(team.id)}`;
  } catch (error) {
    newTeamError.textContent = error.message;
    newTeamError.hidden = false;
    newTeamConfirm.disabled = false;
    newTeamCancel.disabled = false;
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

function restoreCalendarRange() {
  if (location.pathname !== "/") return;
  const params = new URLSearchParams(location.search);
  const view = params.get("calendarView");
  if (view === null) return;
  if (view === "weeks" || view === "year") {
    setCalendarView(view);
    return;
  }
  const month = params.get("calendarMonth");
  if (view === "month" && month) {
    setCalendarMonth(month);
    if (monthInput.value === month) {
      setCalendarView(view);
      return;
    }
    setCalendarMonth(localDateString(new Date()).slice(0, 7));
  }
  showError(t("De kalenderweergave of maand is ongeldig."));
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
document.querySelector("#profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();
  try {
    const preference = document.querySelector("#profile-language").value;
    const result = await api(`/api/teams/${currentTeam.id}/profile`, { method: "PATCH",
      body: JSON.stringify({ name: document.querySelector("#profile-name").value, language: preference === "auto" ? null : preference,
        schoolHolidayRegion: document.querySelector("#profile-school-region").value }) });
    currentUser.language = result.language;
    currentUser.schoolHolidayRegion = result.schoolHolidayRegion;
    applyLanguage(currentUser.language);
    await refreshTeam();
    showStatus(t("Profiel opgeslagen."));
  } catch (error) { showError(error.message); }
});

document.querySelector("#team-switch").addEventListener("change", (event) => {
  pageNavigationSequence += 1;
  pageNavigationPending = false;
  const url = new URL(location.href);
  if (location.pathname === "/") {
    if (calendarView === "month" && !monthInput.value) {
      event.target.value = currentTeam.id;
      showError(t("Kies eerst een geldige kalendermaand."));
      return;
    }
    url.searchParams.set("calendarView", calendarView);
    if (calendarView === "month") url.searchParams.set("calendarMonth", monthInput.value);
    else url.searchParams.delete("calendarMonth");
  }
  url.searchParams.set("team", event.target.value);
  location.href = url.href;
});

const leaveDialog = document.querySelector("#leave-dialog");
const deleteAccount = document.querySelector("#delete-account");
const deletePassword = document.querySelector("#delete-password");
document.querySelector("#leave-team").addEventListener("click", () => {
  document.querySelector("#leave-error").hidden = true;
  document.querySelector("#leave-team-name").textContent = currentTeam.name;
  leaveDialog.showModal();
});
document.querySelector("#leave-cancel").addEventListener("click", () => leaveDialog.close());
leaveDialog.addEventListener("close", () => {
  deleteAccount.checked = false;
  deletePassword.value = "";
  deletePassword.required = false;
  document.querySelector("#delete-account-fields").hidden = true;
  document.querySelector("#leave-confirm").textContent = t("Definitief verlaten");
});
deleteAccount.addEventListener("change", () => {
  document.querySelector("#delete-account-fields").hidden = !deleteAccount.checked;
  deletePassword.required = deleteAccount.checked;
  document.querySelector("#leave-confirm").textContent = t(deleteAccount.checked ? "Account definitief verwijderen" : "Definitief verlaten");
});
document.querySelector("#leave-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = document.querySelector("#leave-confirm");
  const error = document.querySelector("#leave-error");
  error.hidden = true;
  button.disabled = true;
  try {
    if (deleteAccount.checked) {
      await api("/api/account", { method: "DELETE", body: JSON.stringify({ confirm: true, password: deletePassword.value }) });
    } else {
      await api(`/api/teams/${currentTeam.id}/membership`, { method: "DELETE", body: JSON.stringify({ confirm: true }) });
    }
    location.href = "/";
  } catch (problem) {
    error.textContent = problem.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
});

const sharingInput = document.querySelector("#calendar-sharing");
const sharingDialog = document.querySelector("#sharing-dialog");
sharingInput.addEventListener("change", async () => {
  clearError();
  showStatus("");
  if (sharingInput.value === "shared") {
    const base = document.querySelector("#sharing-base");
    base.replaceChildren(...currentTeams.map((team) => new Option(team.name, team.id)));
    base.value = currentTeam.id;
    sharingDialog.dataset.confirmed = "false";
    document.querySelector("#sharing-error").hidden = true;
    sharingDialog.showModal();
    return;
  }
  sharingInput.disabled = true;
  try {
    await api(`/api/teams/${currentTeam.id}/calendar-settings`, {
      method: "PATCH", body: JSON.stringify({ mode: "individual" }),
    });
    showStatus(t("Kalendergegevens opgeslagen."));
  } catch (error) {
    sharingInput.value = "shared";
    showError(error.message);
  } finally {
    sharingInput.disabled = false;
  }
});
sharingDialog.addEventListener("close", () => {
  if (sharingDialog.dataset.confirmed !== "true") sharingInput.value = "individual";
});
document.querySelector("#sharing-cancel").addEventListener("click", () => sharingDialog.close());
document.querySelector("#sharing-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = document.querySelector("#sharing-confirm");
  const error = document.querySelector("#sharing-error");
  error.hidden = true;
  button.disabled = true;
  try {
    await api(`/api/teams/${currentTeam.id}/calendar-settings`, {
      method: "PATCH", body: JSON.stringify({ mode: "shared", confirm: true, baseTeamId: document.querySelector("#sharing-base").value }),
    });
    sharingDialog.dataset.confirmed = "true";
    sharingDialog.close();
    await refreshTeam();
    showStatus(t("Kalendergegevens opgeslagen."));
  } catch (problem) {
    error.textContent = problem.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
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
  if (!allowRegistration && !invitationToken) {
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
    else if (invitationToken) await showInvitation();
    else await loadAccount();
  } catch (error) { showError(error.message); }
});
document.querySelector("#sign-out").addEventListener("click", async () => {
  try { await api("/api/logout", { method: "POST", body: "{}" }); location.href = "/"; }
  catch (error) { showError(error.message); }
});

document.querySelector("#accept-invitation").addEventListener("click", async () => {
  clearError();
  const button = document.querySelector("#accept-invitation");
  button.disabled = true;
  try {
    const result = await api("/api/invitations/accept", { method: "POST", body: JSON.stringify({ token: invitationToken }) });
    location.href = `/?team=${result.teamId}`;
  } catch (error) {
    showError(error.message);
  } finally {
    button.disabled = false;
  }
});
document.querySelector("#invitation-sign-out").addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST", body: "{}" });
    location.reload();
  } catch (error) { showError(error.message); }
});

async function showInvitation() {
  const invitation = await api(`/api/invitation?token=${encodeURIComponent(invitationToken)}`);
  const response = await fetch("/api/me");
  if (response.status === 401) {
    showAuth();
    document.querySelector("#account-email").value = invitation.email;
    document.querySelector("#account-email").readOnly = true;
    document.querySelector("#invite-description").textContent = t("Word lid van {name}", { name: invitation.teamName });
    return;
  }
  if (!response.ok) throw new Error(t("Je account kon niet worden geladen. Probeer het opnieuw."));
  const { user } = await response.json();
  currentUser = user;
  applyLanguage(user.language);
  document.querySelector("#auth").hidden = false;
  document.querySelector("#auth-form").hidden = true;
  document.querySelector("#auth-toggle").hidden = true;
  document.querySelector("#forgot-password").hidden = true;
  document.querySelector("#invite-accept").hidden = false;
  document.querySelector("#auth-title").textContent = t("Uitnodiging");
  document.querySelector("#invite-description").textContent =
    `${t("Word lid van {name}", { name: invitation.teamName })} ${t("Je bent ingelogd als {email}.", { email: user.email })}`;
}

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
  currentTeams = teams;
  applyLanguage(currentUser.language);
  restoreCalendarRange();
  document.querySelector("#auth").hidden = true;
  document.querySelector("#account-nav").hidden = false;
  const teamId = new URLSearchParams(location.search).get("team") ?? teams[0]?.id;
  if (teamId) {
    await setTeam(await api(`/api/teams/${encodeURIComponent(teamId)}`));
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
    await showInvitation();
  } else {
    await loadAccount();
  }
}
initialize().catch((error) => showError(error.message));
