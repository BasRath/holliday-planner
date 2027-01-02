import { parse } from "parse5";

const source = "https://www.rijksoverheid.nl/themas/onderwijs/schoolvakanties/overzicht-schoolvakanties-per-schooljaar";
const months = ["januari", "februari", "maart", "april", "mei", "juni",
  "juli", "augustus", "september", "oktober", "november", "december"];
const names = ["Herfstvakantie", "Kerstvakantie", "Voorjaarsvakantie", "Meivakantie", "Zomervakantie"];
const regions = ["north", "central", "south"];
const cacheDuration = 24 * 60 * 60 * 1000;

function* elements(node, tagName) {
  if (node.tagName === tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child, tagName);
}

function text(node) {
  if (node.nodeName === "#text") return node.value;
  return (node.childNodes ?? []).map(text).join("");
}

function date(year, month, day) {
  const result = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const parsed = new Date(`${result}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== result) {
    throw new Error("Ongeldige datum in schoolvakantiegegevens.");
  }
  return result;
}

function parsePeriod(value, schoolYear) {
  const match = value.replace(/\s+/g, " ").trim().toLowerCase()
    .match(/^(\d{1,2}) ([a-z]+)(?: (\d{4}))? t\/m (\d{1,2}) ([a-z]+) (\d{4})$/);
  if (!match) throw new Error("Onbekend datumformaat in schoolvakantiegegevens.");
  const startMonth = months.indexOf(match[2]) + 1;
  const endMonth = months.indexOf(match[5]) + 1;
  if (!startMonth || !endMonth) throw new Error("Onbekende maand in schoolvakantiegegevens.");
  const endYear = Number(match[6]);
  const startYear = match[3] ? Number(match[3]) : endYear - (startMonth > endMonth ? 1 : 0);
  const startDate = date(startYear, startMonth, Number(match[1]));
  const endDate = date(endYear, endMonth, Number(match[4]));
  if (startDate > endDate || startDate < `${schoolYear}-08-01` || endDate >= `${schoolYear + 1}-10-01`) {
    throw new Error("Schoolvakantie valt buiten het verwachte schooljaar.");
  }
  return { startDate, endDate };
}

function schoolYearLinks(html) {
  const links = new Map();
  for (const link of elements(parse(html), "a")) {
    const href = link.attrs?.find((attribute) => attribute.name === "href")?.value;
    if (!href) continue;
    let url;
    try { url = new URL(href, source); } catch { continue; }
    if (url.origin !== new URL(source).origin || url.search || url.hash) continue;
    const prefix = `${new URL(source).pathname}/overzicht-schoolvakanties-`;
    if (!url.pathname.startsWith(prefix)) continue;
    const match = url.pathname.slice(prefix.length).match(/^(\d{4})-(\d{4})$/);
    if (match && Number(match[2]) === Number(match[1]) + 1) links.set(Number(match[1]), url.href);
  }
  if (!links.size) throw new Error("Geen schooljaren gevonden op de pagina van de Rijksoverheid.");
  return links;
}

function parseSchoolYear(html, year) {
  const tables = [...elements(parse(html), "table")];
  const table = tables.find((candidate) => {
    const headings = [...elements(candidate, "th")].map((heading) => text(heading).trim());
    return ["Regio Noord", "Regio Midden", "Regio Zuid"].every((heading) => headings.includes(heading));
  });
  if (!table) throw new Error("Schoolvakantietabel of regio's ontbreken.");
  const rows = [...elements(table, "tr")];
  const header = rows.find((row) => {
    const headings = [...elements(row, "th")].map((heading) => text(heading).trim());
    return ["Regio Noord", "Regio Midden", "Regio Zuid"].every((heading) => headings.includes(heading));
  });
  const headerNames = [...elements(header, "th")].map((heading) => text(heading).trim()).filter(Boolean);
  if (headerNames.join("|") !== "Regio Noord|Regio Midden|Regio Zuid") {
    throw new Error("Onbekende regio-indeling in schoolvakantietabel.");
  }
  const found = new Set();
  const holidays = [];
  for (const row of rows) {
    const heading = [...elements(row, "th")][0];
    const name = heading && text(heading).trim();
    if (!name || row === header) continue;
    if (!names.includes(name) || found.has(name)) throw new Error("Onbekende schoolvakantie in tabel.");
    const cells = [...elements(row, "td")];
    if (cells.length !== 3) throw new Error("Niet alle schoolvakantieregio's zijn beschikbaar.");
    found.add(name);
    for (let index = 0; index < regions.length; index += 1) {
      holidays.push({ name, schoolYear: `${year}-${year + 1}`, region: regions[index], ...parsePeriod(text(cells[index]), year) });
    }
  }
  if (found.size !== names.length) throw new Error("Niet alle schoolvakanties zijn beschikbaar.");
  return holidays;
}

export function createSchoolHolidayService({ fetch: fetchSource = globalThis.fetch, now = Date.now } = {}) {
  const cache = new Map();
  const pending = new Map();

  async function load(url, parseResponse) {
    const stored = cache.get(url);
    if (stored && stored.expires > now()) return stored.value;
    if (pending.has(url)) return pending.get(url);
    const request = (async () => {
      const response = await fetchSource(url, { signal: AbortSignal.timeout(10_000), redirect: "error" });
      if (!response.ok) throw new Error(`Schoolvakantiebron gaf status ${response.status}.`);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let html = "";
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 2_000_000) {
          await reader.cancel();
          throw new Error("Schoolvakantiebron is te groot.");
        }
        html += decoder.decode(value, { stream: true });
      }
      html += decoder.decode();
      const value = parseResponse(html);
      cache.set(url, { value, expires: now() + cacheDuration });
      return value;
    })();
    pending.set(url, request);
    try { return await request; } finally { pending.delete(url); }
  }

  async function get(from) {
    if (typeof from !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new Error("Ongeldige datum.");
    const [year, month, day] = from.split("-").map(Number);
    if (year < 2 || year > 9998 || date(year, month, day) !== from) throw new Error("Ongeldige datum.");
    const lastDay = new Date(Date.UTC(year + 1, month, 0)).getUTCDate();
    const until = date(year + 1, month, Math.min(day, lastDay));
    const links = await load(source, schoolYearLinks);
    const selected = [];
    for (let schoolYear = year - 1; schoolYear <= year + 1; schoolYear += 1) {
      if (`${schoolYear}-08-01` < until && `${schoolYear + 1}-10-01` > from) selected.push(schoolYear);
    }
    const missingYears = selected.filter((schoolYear) => !links.has(schoolYear))
      .map((schoolYear) => `${schoolYear}-${schoolYear + 1}`);
    const pages = await Promise.all(selected.filter((schoolYear) => links.has(schoolYear))
      .map((schoolYear) => load(links.get(schoolYear), (html) => parseSchoolYear(html, schoolYear))));
    const holidays = pages.flat().filter((holiday) => holiday.endDate >= from && holiday.startDate < until)
      .sort((left, right) => left.startDate.localeCompare(right.startDate) ||
        left.name.localeCompare(right.name) || regions.indexOf(left.region) - regions.indexOf(right.region));
    return { from, until, holidays, missingYears };
  }
  return { get };
}
