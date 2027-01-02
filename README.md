# Holliday planner

A shared team planner with username/password accounts, personal weekly or biweekly schedules, and Dutch public holidays. Biweekly schedules alternate from the Monday of the week they are enabled.

## Run locally

Requires Node.js 22 or later.

```sh
npm install
npm start
```

Open <http://127.0.0.1:4173>. Register an account and create a team. Members can view the calendar, invite teammates, and edit their own profile, schedule, and holidays. Individual days of another member can be changed only after acknowledging a warning; recurring schedules and holiday ranges remain owner-only. Name, language, and schedule setup lives on **Mijn profiel / My profile**, separate from the calendar.

An account can belong to multiple teams. Under **Teamlidmaatschap / Team membership** on **Mijn profiel / My profile**, use **Nieuw team aanmaken / Create a new team** to create another team after reviewing the confirmation; existing memberships remain, and the new team uses the shared personal calendar by default. An invited person with an existing account can sign in through the invitation and accept it; the invitation must match the account's email and can be used once. Use **Team kiezen / Choose team** to switch teams; the calendar retains its selected view and month when switching from the calendar page. The account display name is the same in all teams.

Personal schedules, vacation ranges, and day entries are shared between the account's teams by default. On **Mijn profiel / My profile**, select **Afzonderlijk voor dit team / Separate for this team** to start with a copy and manage that team's data independently. To share again, choose which team provides the data and confirm: its data replaces the shared data used by all sharing teams, and the current team's separate copy is removed. Editing another member's shared day can affect that member's other teams; the editor warns about this. Existing accounts with different data in multiple teams retain separate copies during migration.

On the profile page, **Team verlaten / Leave team** requires confirmation and names the team being left. Personal calendar data and the account are retained when leaving, and an existing account can rejoin through a new invitation; separate team data is restored on rejoining. When the last member leaves, the team, its events, and invitations are permanently removed. The confirmation also offers permanent account deletion, requiring the current password: this removes the account, its personal data and sessions, and all its memberships. Other teams remain unless they have no members left.

The interface defaults to the browser's primary language: Dutch variants use Dutch, English variants use English, and all other languages fall back to English. On **Mijn profiel / My profile**, choose **Nederlands**, **English**, or **Browsertaal / Browser default**, then save the profile. An explicit preference is stored with the account in SQLite/Turso and takes precedence on other browsers and devices; returning to the browser default clears that override. Existing accounts automatically follow the browser until a preference is saved.

The calendar, profile and events links keep the same header in place while refreshing team data. Their URLs remain directly accessible, support browser back and forward, and can be opened in a new tab.

Interface labels, navigation, accessible names, date formatting, workdays, holiday names, status messages, and API errors use the selected language. The uppercase brand mark is **V** in Dutch and **H** in English, including after switching the profile language. Team/member names and entered event names are never translated. The examples below use Dutch labels; the English interface has corresponding translations. Invitation and recovery emails currently retain their Dutch wording.

Open **Schoolvakanties / School holidays** on the team calendar or events page for a reference overview of school holidays in the European Netherlands. The next 12 calendar months begin today and end just before the same date next year (February 29 is clamped to February 28 in a non-leap year); holidays overlapping the period are included. These dates never create or change calendar entries, absences, or events. All three regions are shown by default. In **Mijn profiel / My profile**, save a **Schoolvakantieregio / School holiday region** to filter the calendar overview; the events page always shows all three regions.

Holiday dates are shown in a table with a fixed column for each visible region and a row for each holiday and school year. A dash means that region's holiday falls outside the displayed period. On narrow screens, scroll the table horizontally to see every region.

The server discovers published school years from the [Rijksoverheid](https://www.rijksoverheid.nl/themas/onderwijs/schoolvakanties/overzicht-schoolvakanties-per-schooljaar) when the overview is opened and caches successful source pages for 24 hours, so newly published years are picked up automatically. It sends no account or team information to the source. If a necessary school year has not yet been published, the overview warns that it is incomplete; source or format errors are shown with a retry option. Autumn and spring dates are recommendations, schools can extend the May holiday, and actual dates may differ; check your school guide.

The default view shows six weeks beginning with the current Monday. The synchronized **Weergave / View** selectors above and below the calendar also offer a month view and **Rest van het jaar / Remainder of year**. The year view starts on the current Monday and ends on the Sunday of the week containing December 31 of the current year, including adjacent-year dates needed to complete those weeks. Flat, compact week tables with date-range headings sit side by side when space allows. Use **Volgende maand / Next month** to move forward, or the synchronized month pickers to choose any month, including previous months and across year boundaries; these controls switch back to month view. **Huidige weken** or the current-weeks view option restores the default view from either location. Navigation marks the current page, and controls have visible keyboard focus.

All persistent data now lives in SQLite locally or Turso in production: accounts, teams, members, schedules, holidays, day overrides, events, sessions, and invitations. Passwords are hashed using scrypt; sessions use HttpOnly cookies. Account creation, invitation consumption, and membership creation share one transaction. Personal calendar changes update an account-scoped calendar atomically without rewriting other members' data.

The calendar displays localized names for Dutch public holidays and marks them as `Feestdag` / `Public holiday` in every member's row, including when they fall on a weekend. Public holidays use amber, part-time days off use purple, and ordinary weekends use gray. A recorded personal holiday keeps its `Vakantie` marking. Employers may apply different rules for days off.

Click a day (or focus it and press Enter) to set `Vakantie`, `Verlof`, `Studie`, `Werkdag`, or `Parttime`. Scheduled and manually entered part-time days both show `Parttime`; working days remain blank, including manually selected `Werkdag` overrides. These overrides apply only to the selected date, including weekends or public holidays, and do not modify the recurring schedule or recorded vacation ranges. Choose `Volgens werkschema en vakanties` to remove the override and restore the original marking. Editing another member's day shows a warning naming that member and requires explicit confirmation before saving. The API also requires this confirmation; cancelling changes nothing.

For `Vakantie`, `Verlof`, and `Studie`, the day editor offers `Hele dag`, `Ochtend`, and `Middag`. A morning absence colors only the left half of the cell; an afternoon absence colors only the right half. The label stays in its usual position. The remaining half has the ordinary weekday or weekend background. Half-day selections are saved per date, including when editing another member after confirmation; existing entries remain full days. Vacation ranges entered through `Mijn vakantie vastleggen` still apply to whole days.

Manage yearly team events on the separate **Evenementen** page. Choose a year and add a name, **Begindatum evenement**, and **Einddatum evenement**. Both dates use native day and month dropdowns with the selected year displayed read-only: no year navigation, and no day or month selected initially. Available days follow the month's length and Gregorian leap-year rules. Changing the year clears both dates; changing to a shorter month clears a day that no longer exists. New events entered through this form stay within the selected year. Both boundary dates are included; the end date defaults to the start date for a single-day event and cannot precede it. Existing events remain single days. Existing cross-year periods and the API's cross-year support remain unchanged. Events are listed in date order in every year their period overlaps; they do not repeat automatically each year. All members of the team can add and remove events. Event names appear in the calendar headers and mark an amber `Evenement` day off for team members, including weekends and recurring part-time days. Public holidays retain their `Feestdag` label. Recorded vacation ranges and explicit day overrides (including working days and half-day absences) always take precedence and are never modified by adding or removing an event.

For members of multiple teams, an event in another team is automatically shown as an anonymous `Evenement / Event` in that member's row when the member is available in both teams. The other team's name and event details are not disclosed. Working schedules, public holidays, vacations and day overrides are considered independently in both calendars; an explicit working-day override counts as available. With a half-day absence, the event is shown only in the remaining half when available in both teams. These indicators do not create or alter calendar entries and disappear when the event or relevant membership is removed.

## SQLite locally

No database server or Docker is required. `npm start` creates `.data/planner.db` and applies the versioned schema automatically. Set `DATABASE_PATH` to choose a different local file. You can copy [.env.example](./.env.example) to `.env`; `npm start` loads it if present. Never commit `.env`, tokens, or database files.

On the first local startup, an empty database imports the existing `.data/teams.json` and `.data/teams.json.accounts.json` together in one transaction. Set `PLANNER_DATA_PATH` to select a different legacy team JSON file; its account file must have the `.accounts.json` suffix. IDs, password hashes, sessions, members, schedules, holidays, events, and day overrides are preserved. The original files are not changed or deleted. An import marker prevents reimporting stale JSON on subsequent starts. Malformed data fails startup and rolls back the import.

After migration, SQLite is authoritative: editing the old JSON files has no effect. Keep them as migration backups. Use a SQLite-aware backup tool, or stop the app before copying the database file.

Before upgrading an existing deployment to the shared-calendar schema, back up its database and stop all older application instances. The migration preserves existing personal data transactionally; older application versions must not continue writing to the migrated database.

## Turso in production

Create a **libSQL-compatible Turso database** and an authentication token using Turso's dashboard or CLI. Configure your hosting provider's environment/secret settings:

```text
NODE_ENV=production
TURSO_DATABASE_URL=libsql://your-database.turso.io
TURSO_AUTH_TOKEN=<database authentication token>
APP_BASE_URL=https://your-planner.example
```

Run `npm ci` and then `npm start`. The same schema is applied to Turso automatically. Production binds to `0.0.0.0` and respects `PORT`; `HOST` can override the bind address. HTTPS should be provided by your hosting platform.

**Turso never imports local JSON or demo/account data**, even if legacy files or `PLANNER_DATA_PATH` are present. A new production database starts empty; register a new account, or provision one using the CLI below when public registration is disabled, and create a team there. Do not include `.data` or `.env` in deployment artifacts. Missing Turso credentials or a public HTTPS URL fail startup rather than silently falling back to local storage. Local recovery links are not generated for Turso.

The app uses `@libsql/client` for both SQLite files and remote Turso, without embedded replicas or synchronizing local demo data to the cloud. Configure Turso backups and keep the authentication token in your hosting provider's secret store.

## Account registration and CLI provisioning

Public signup is enabled by default. To hide **Account aanmaken** and reject direct public registration requests, configure:

```text
ALLOW_REGISTRATION=false
BOOTSTRAP_EMAIL=owner@example.com
```

Restart the server after changing these settings. `ALLOW_REGISTRATION` accepts only `true` or `false`. Disabling it requires a valid `BOOTSTRAP_EMAIL`; missing or invalid configuration fails startup. This email identifies the account to provision, is not sent email automatically, and is not exposed in the public application configuration. Existing accounts can still sign in. Valid email invitations can still create accounts and team memberships; invalid, expired, or used invitations remain rejected.

With `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and `BOOTSTRAP_EMAIL` configured in the environment or the repository's `.env`, run:

```sh
npm run create-user -- --username sam --name "Sam"
```

Run this in an interactive terminal on a machine with access to Turso. The command prints the target database hostname and asks for the password twice without displaying it. Passwords must contain 12 to 128 characters; do not put passwords in command arguments, environment variables, or shell history. `--name` is optional and defaults to the username. `npm run create-user -- --help` shows usage.

The CLI is **Turso-only**: it refuses local SQLite and missing remote credentials rather than falling back to a local file. It creates a new account using `BOOTSTRAP_EMAIL` and the same validation, scrypt hashing, and transactional writes as ordinary registration. It does not reset existing accounts or overwrite their passwords; duplicate usernames or emails fail explicitly. After creation, sign in normally and create a team. The CLI never imports local JSON into Turso.

## Email invitations

Any team member can invite new users by email. Configure Resend with environment variables before starting the server:

```sh
export RESEND_API_KEY='<your Resend API key>'
export INVITATION_FROM='vakantieplanner@rath-daad.nl'
export APP_BASE_URL='http://127.0.0.1:4173'
npm start
```

Verify the sender domain in Resend. Set `APP_BASE_URL` to an address recipients can reach; localhost links work only on the same computer. Invitations expire after seven days and can be accepted once. Acceptance creates the invited user's account and team membership. Missing configuration and delivery errors are shown explicitly; no fake success or automatic emails to placeholder accounts.

## Forgotten passwords

Choose **Wachtwoord vergeten?** on the sign-in form and enter the email address of your account. Password recovery uses the same Resend configuration and sender as invitations: set `RESEND_API_KEY`, optionally `INVITATION_FROM`, and a reachable `APP_BASE_URL`. The email includes your username and a link to choose and confirm a new password. Existing passwords cannot be retrieved or resent because only scrypt hashes are stored. Password recovery remains available when `ALLOW_REGISTRATION=false`, including for accounts created through the CLI.

Reset links expire after **30 minutes** and can be used only once. Only their hashes are stored in SQLite/Turso; the schema upgrades automatically. A successful reset changes the password and revokes all existing sessions and outstanding reset links in one transaction. You must then sign in with the new password. Invalid, expired, or used links and mismatched passwords show Dutch errors; invalid passwords do not consume a valid link. Reset forms can be reloaded before submitting; the token is removed from the URL after success, and the page does not send referrers.

Requests return the same confirmation for registered and unknown addresses to avoid disclosing account existence. No email is sent to unknown addresses. Delivery/configuration failures are reported explicitly and unsuccessful delivery leaves no usable link. Requests are limited to three per email address and twenty per client address per 15 minutes, per server process. Passwords are never included in emails.

## Existing demo teams

Existing local fake members retain their schedules and holidays. Missing email addresses receive random placeholders ending in `@rath-daad.nl`. They do not receive passwords or outbound emails. After local import, teams without authentication receive a one-time local setup link printed by the server. Follow that link to create an account with access to the team. Already authenticated teams retain their accounts and sessions. Fake members' recurring schedules remain read-only; their individual days can be changed with the same warning and confirmation as other team members.

If you need a new setup link, stop the server, then start it with the team's ID from its URL:

```sh
PLANNER_SETUP_TEAM='<team ID>' npm start
```

Treat setup links as private: they grant access to the existing team. This local recovery mechanism requires control of the server environment and is disabled for Turso.

## End-to-end tests

The acceptance scenarios are in [tests/e2e/features](./tests/e2e/features) and run in Chromium with Playwright and Gherkin:

Every scenario and scenario outline contains exactly one `Given`, one `When`, and one `Then`, in that order. Additional `And` steps continue the preceding phase. Checks that need a subsequent action belong in separate scenarios, with the earlier state prepared in `Given`. `npm test` enforces this structure for every feature file. Edit the `.feature` sources, not the ignored `.features-gen` output; the e2e command regenerates the Playwright tests.

```sh
npm test
npm run test:e2e
```

`npm test` verifies local SQLite files, restart persistence, atomic legacy import, independent connections, production configuration guards, registration settings, and CLI provisioning safeguards. Provisioning tests inject temporary SQLite connections to verify the shared account writes without connecting to Turso. Password-prompt tests verify concealed input and terminal cleanup.

Password-recovery tests cover hashed token persistence, expiry, single-use and concurrent consumption, session revocation (including stale logins), failed delivery, and request limits. Gherkin scenarios exercise email recovery, password changes, invalid/used/expired links, form reloading, mismatched confirmation, delivery errors, non-identifying responses, and recovery with public signup disabled.

Playwright/Gherkin tests launch isolated planner servers on ports 4174 (public signup) and 4175 (closed signup), plus a mail stub on 4176. Both planners use `.data/e2e-4174.db` rather than the interactive database, allowing existing accounts and invitations to be prepared through the open-signup server and exercised through the closed-signup server. Turso credentials are explicitly disabled for these servers. Tests do not send real email, connect to production, or modify the interactive planner's team data. Set `PLAYWRIGHT_PORT` to change the base port; the closed-signup server uses that port plus one and the mail stub uses that port plus two.

School-holiday service tests use synthetic government pages and a mocked fetch, and Playwright intercepts school-holiday requests; the test suite does not contact the government website.
