# Changes

## Phase 0 — Setup (11 December 2026)

What was set up:
- Folder layout created in the Exercise-Tracker folder (no nested app folder): `index.html`, `css/`, `js/`, `vendor/`, `README.md`, this file, and `.gitignore`.
- sql.js 1.17.0 (SQLite in the browser, MIT license) added to `vendor/sql.js/`.
- Lucide icons 1.90.0 (ISC license, Feather-derived icons MIT) added to `vendor/lucide/` as one icon sheet (`sprite.svg`) plus the keyword list (`tags.json`) for icon suggestions. The exact license text is copied in and recorded in README.md.
- A smoke test page that starts SQLite in memory and shows its version. No tables and no saved data yet.
- Local Git for version history, with no remote. GitHub waits until Phase 6.

Decisions made by the user (11 December 2026):
- App root is the Exercise-Tracker folder itself.
- Local testing uses Node.js (`npx http-server`). The iPhone will use GitHub Pages.
- Lucide approved as the icon library, on condition that its exact license text is kept in the project and recorded in README.md.
- GitHub repository is created only in Phase 6. Until then, local Git only.
- Editing logs: a logged set can be fixed (edited or deleted) after saving.
- Weekly plan repeats every week. Vacations and rest days are dated exceptions on top of it. No calendar-date planning.
- Rest days in the weekly plan are marked explicitly, so the plan always shows every day.
- Exercises can be picked from the library or created while building a session.
- Missed workouts in stats: auto rest days on vacation dates are not counted as missed (default kept).

## Phase 1 — Database (11 December 2026)

What was built:
- `js/db/schema.js`: the database structure as numbered migrations (patch scripts). Migration 1 creates the 10 tables from CLAUDE.md, their checks, foreign keys and indexes, the profile seed row (metric units, other fields blank), and 5 triggers.
- `js/db/db.js`: opens a database, switches on foreign keys, and applies any migration newer than `PRAGMA user_version`, each inside a transaction.
- `tests/schema-test.html`: a test page with 45 checks, covering one row per table, the rejection of bad data, the unique rules, and every trigger. The database lives in memory only. Saving it comes in Phase 2.

Decisions made by the user (11 December 2026):
- Sessions and exercises are soft-deleted (`archived = 1`). Hard deletes are blocked by database triggers.
- Session and exercise names are unique ignoring case, among active rows only. A name can be reused after archiving. Un-archiving is refused if an active item already has that name.
- One body-metrics row per date. A second entry for the same date updates the existing row.
- The profile row is created on first run with metric units.
- Triggers enforce data rules: no overlapping vacations, logging a workout removes that date's auto rest row, and no hard deletes. Day-status rules stay in app code.
- Weekly plan: a weekday with no sessions is saved as rest, so there is no separate rest button. This replaces the Phase 0 note about marking rest explicitly.
- A vacation on a weekly rest weekday creates no row. An auto rest day inside a vacation shows as "Vacation, rest (auto)".

## Phase 2 — Persistence and backup (11 December 2026)

What was built:
- The database is now saved in the browser (IndexedDB) after every change and reloaded when the app opens. On first run a new database is created and saved.
- **Export backup** creates `workout-tracker-YYYY-MM-DD.sqlite`. It uses the Share sheet on iPhone and a normal download on PC.
- **Import backup** checks the file first. It must be SQLite, pass an integrity check, contain the app's tables, and not come from a newer schema version. Older versions are upgraded. A confirmation shows what is in the current data and in the file before anything is replaced.
- **Undo last import** restores the data from just before the last import, once.
- A reminder banner appears when no export has been made for 7 days or more.
- The app page shows the schema version, the last save time, and a row count for each table.
- New files: `js/db/storage.js`, `js/backup.js`, `js/app.js`, `tests/persistence-test.html` and `.js`. Changed: `js/db/db.js`, `index.html`, `css/style.css`, `README.md`. Removed: `js/smoke-test.js` (replaced by `js/app.js`).

Decisions made by the user (11 December 2026):
- Storage: IndexedDB. The whole database is stored as one record. OPFS was not chosen because sql.js cannot use it directly.
- Save after every change (like autocommit).
- Keep one "before import" safety copy, so an import can be undone once.
- Export reminder after 7 days. The last export date is stored outside the database, so importing an old backup does not reset it.
- `js/smoke-test.js` removed. It stays in Git history.

## Phase 3a — App shell, profile, units, body metrics (11 December 2026)

What was built:
- A bottom tab bar with **Today, Sessions, User, Backup**. The app always opens on Today. Today shows the date (the workout screen comes in Phase 5). Sessions is a placeholder until Phase 4.
- **Profile** (User tab): name, birth year (age shown, calculated), height, description, units. Height is one cm field in metric and feet + inches in imperial. Switching units converts the height on screen and never changes the stored value.
- **Body metrics** (User tab): date (today by default), weight, body fat %, muscle %. At least one value is needed. Fat and muscle must be 0 to 100, and weight must be above 0. A second entry for the same date updates that day's row, and blank fields keep the existing values. The last 5 entries are listed. Tap one to edit or delete it (delete asks first).
- **Units**: everything is stored in metric at full precision and rounded to 2 decimals only on screen. If you open an entry and don't change a field, its exact stored value is kept (no rounding drift).
- **Backup** moved to its own tab, with the row-count summary.
- New files: `js/units.js`, `js/data/user-data.js` (table API for profile and body metrics), `js/tabs/today.js`, `js/tabs/user.js`, `js/tabs/backup.js`, `tests/user-test.html` and `.js`. Changed: `index.html`, `css/style.css`, `js/app.js`, `README.md`.

Decisions made by the user (11 December 2026):
- Phase 3 is split into three checkpoints: 3a (this), 3b weekly plan, 3c vacations, rest days and week view.
- Four tabs: Today, Sessions, User, Backup.
- Height input follows the unit setting (cm, or feet + inches).
- Body-metric entries can be edited and deleted from the last-5 list.
- Manual rest days that overlap another manual rest are refused (built in 3c).

## Phase 3b — Weekly plan (11 December 2026)

What was built:
- **Weekly plan** on the User tab: seven cards, Monday to Sunday. Each day can have several sessions, added from a dropdown, moved up or down, or removed. The same session can be on several days, but only once per day.
- Changes stay on screen as a draft (marked "Unsaved changes") until you press **Save weekly plan**. **Discard changes** throws the draft away. Switching tabs keeps the draft.
- Save writes the whole week in one transaction: the old rows are deleted and the new ones inserted. If anything fails, everything is rolled back. Any day with no sessions is stored as rest (`is_rest = 1`), so all seven weekdays always have rows.
- Only active sessions can be added from the dropdowns. A session that is archived later **stays in the weekly plan**, marked "(archived)", and is kept when the plan is saved again. It can still be removed with the X button. (Decided by the user, 11 December.)
- New files: `js/data/plan-data.js` (table API for weekly_plan), `js/tabs/weekly-plan.js`, `tests/plan-test.html` and `.js` (14 checks, plus an "Add sample sessions" helper until the Sessions tab exists). Changed: `index.html`, `css/style.css`, `js/tabs/user.js`, `README.md`.

## Phase 3c — Vacations, holidays, rest days, week view (11 December 2026)

What was built:
- **Vacations and holidays** (User tab): from date, to date, note. A holiday is a one-day vacation with a note. Tap one in the list to edit or delete it. A vacation that overlaps another is refused, and the message names the one it clashes with. The database trigger is still the safety net.
- **Rest days** (User tab): mark one day or a range. Following the brief ("a rest day is a single-day row"), a range is saved as **one row per day**, so each day can be removed on its own. A day that already has a manual rest is refused, and the whole range is cancelled. A rest may fall inside a vacation. A manual rest replaces any auto rest row on that date.
- **This week** (User tab): Monday to Sunday, with each day's status from the Day status rules 1 to 6: Workout, Planned (with session names), Rest, Rest (weekly plan), Vacation, "Vacation, rest (auto)", "Missed, rest (auto)". It only reads data. The catch-up that writes auto rest rows comes in Phase 5.
- New files: `js/data/exceptions-data.js` (table API for plan_exceptions), `js/day-status.js` (the status rules), `js/tabs/calendar.js`, `tests/calendar-test.html` and `.js` (29 checks, with "today" fixed at 16 Dec 2026). Changed: `index.html`, `css/style.css`, `js/tabs/user.js`, `js/tabs/weekly-plan.js` (refreshes the week after saving), `README.md`.

Note for Phase 5: until the catch-up exists, past working days with no workout show "Missed, rest (auto)", including days before the app was first opened. Phase 5 records the first-open date, so earlier days are not counted (as the brief says).

## Phase 4 — Sessions tab (11 December 2026)

What was built:
- The **Sessions tab** has two views: **Sessions** and **Exercise library**.
- **Sessions:** type a name and press Create, and the session opens in the editor. In the editor you can rename it, change its icon, and build its ordered exercise list. Add exercises from the library, or create a new one on the spot ("New exercise…"). Move them up or down, or remove them. Set planned sets (default 3) and an optional duration, written as minutes:seconds (1:30) or plain minutes (45). Like the weekly plan, changes are a draft until **Save session**, which writes everything in one transaction.
- **Exercise library:** create an exercise with a name, load type (weight, difficulty, distance) and optional icon. Tap one to edit or archive it. Icon and name changes show everywhere the exercise is used.
- **Icons:** while a new name is typed, an icon is suggested from the words, using a small fitness word list first and then Lucide's keywords. "Leg day" suggests footprints, "Bench press" a dumbbell, "Running" a runner. Tap the icon to open a searchable grid of every Lucide icon, or choose "No icon" for the default dumbbell. A blank icon is stored as empty and never blocks saving.
- **Archive and restore:** sessions and exercises are archived, never deleted. Each view has an "Archived" list with a Restore button. Restore is refused if an active item already uses the name.
- The temporary "Add sample sessions" helper was removed from the plan test page.
- New files: `js/data/library-data.js` (table API for exercises, sessions and session_exercises), `js/icons.js`, `js/tabs/sessions.js`, `tests/library-test.html` and `.js` (23 checks). Changed: `index.html`, `css/style.css`, `js/app.js`, `tests/plan-test.html` and `.js`, `README.md`.

Decisions made by the user (11 December 2026):
- An archived exercise stays in the sessions that use it, marked "(archived)". It cannot be newly added.
- Archived sessions and exercises can be restored from an Archived list.
- An exercise's load type is locked once it has logged sets.
- The same exercise cannot be in one session twice.
- Planned sets default to 3. Duration is entered as minutes:seconds and stored in seconds.
- No icon chosen: stored blank, shown as the default dumbbell.

## Phase 5 — Today tab (11 December 2026)

What was built:
- **Catch-up on open:** each time the app opens, it walks the days from the last processed date up to yesterday. A working day with no workout gets an auto rest row ("Missed, rest (auto)"). Everything is written in one transaction. The first time the app opens, it only records today as the first-open date. Days before that date show "Not tracked", so they are never counted as missed. This fixes the Phase 3 note.
- **Today tab:** shows the date with ‹ › arrows to look at past days (future days are blocked) and "Back to today". A status line and a banner explain the day: planned, rest, vacation, or missed.
- **Exercise table:** one row per exercise of the session, with the all-time best, max reps, and sets saved out of planned. Tap a row to open it. It shows "Last time" and one line per set: reps (weight exercises only), value in your units (or level), and time. Grey hints show last time's values. ✓ saves a set, 🗑 deletes it, "+ Add set" adds a line.
- **Logging:** the first saved set creates the day's workout for that session. A saved set can be edited. Deleting the last set removes the empty workout, and if that day is in the past and now counts as missed, its auto rest row comes back.
- **Other days:** on a rest, vacation or unplanned day, "Log workout: choose a session…" starts a workout. On a day with nothing planned, "Mark this day as rest" adds a manual rest.
- New files: `js/catch-up.js`, `js/data/log-data.js` (table API for workout_logs and set_logs), `tests/today-test.html` and `.js` (17 checks). Changed: `js/day-status.js` (Not tracked status, app_state helpers, day plan), `js/tabs/today.js` (rewritten), `js/app.js` (runs the catch-up on open and after import), `js/tabs/backup.js`, `index.html`, `css/style.css`, `README.md`.

Decisions made by the user (11 December 2026):
- Best column shows the all-time best. The open row shows "Last time".
- "Log workout" on a day with nothing planned means choosing a session. A free workout without a session comes later.
- The arrows go to past days only.
- One workout per session per day.
- Deleting the last set removes the empty workout.
- Grey hints show last time's values.

## Phase 6 — Mobile polish and install (11 December 2026)

What was built:
- **Design pass** (`css/style.css` rewritten). All colours and sizes now come from a short list of variables at the top of the file, so the look can be changed in one place. Teal accent colour; grey page with white rounded cards instead of boxed borders; filled input fields; clearer buttons (main action filled teal, delete actions red-tinted); exercise icons in coloured circles on Today; the ✓ save button turns green once a set is saved; a frosted bottom tab bar.
- **Tidier and smaller (user feedback):** body text 14px, small uppercase section headings, tighter spacing, compact tables and set rows, field labels shown once above the set rows, and the "+ Add session…", "+ Add exercise…" and "+ Add set" controls shown as quiet teal links. Text inside input boxes stays 16px, because iPhone Safari zooms the page in on any smaller input.
- **User › Me redesigned (user's request, from an approved mockup):** a kg | lb switch at the top (saves straight away, converts what is on screen); one settings-style list with Name, Birth year, Height, Weight, Body fat, Muscle and Notes; weight, body fat and muscle pre-filled from the last entry; one **Save** stores the profile and, if the metrics changed, records them for today (both in one transaction); "Recent entries" (last 5) open an edit popup with date, values, Save and Delete. No "New entry" labels and no date field on the main screen.
- **Dark mode:** follows the iPhone's Light/Dark setting automatically.
- **User tab split into three views** (Me, Week plan, Days off) with a switch at the top, instead of one very long page. The Save weekly plan buttons stay visible while scrolling the plan.
- **Home Screen install:** `manifest.webmanifest`, app icons in `icons/`, and iPhone settings in `index.html` so the app opens full screen with its own name ("Workouts") and icon, clear of the notch and home bar.
- **Offline:** `sw.js` keeps a copy of the app's files so it opens with no signal (network first, saved copy as fallback). It does not touch the data.
- README: GitHub Pages deploy steps, iPhone install steps, and how to test from the iPhone over Wi-Fi.
- New files: `manifest.webmanifest`, `sw.js`, `icons/apple-touch-icon.png`, `icons/icon-192.png`, `icons/icon-512.png`. Changed: `css/style.css`, `index.html`, `js/app.js`, `js/tabs/user.js`, `README.md`.
- **Whole-app redesign (user's request, from approved mockups):** the same settings-style look as User › Me on every screen, using popups (bottom sheets) for editing.
  - **Today:** a "This week" strip at the top (Monday to Sunday, a coloured dot per day; tap a past day to open it). Below it, the day with ‹ › arrows, a card for rest, vacation or missed days, one switch button per session when the day has two or more, and a progress bar ("3 of 7 sets done"). Each exercise is a bar showing its best set and "1/3" sets done; tap it to open its set rows. The "+ Add set" link is now a + icon on the open exercise's bar. A saved set shows a bin to delete it; a new or changed set shows ✓ to save it.
  - **Sessions:** one list showing each session's exercise count and its weekdays from the weekly plan. The editor has drag handles to reorder, − / + buttons for sets, and a popup per exercise for duration and Remove. Adding an exercise opens a picker popup, with "New exercise" inside it. The Exercises list opens a popup to edit name, type and icon.
  - **Week plan:** one row per weekday with session chips; + adds a session through a picker, × removes one. Save and Discard appear only when something changed.
  - **Days off:** a month calendar. Touch a day and drag to the last day, or tap the first day then the last (also across months). A popup asks for vacation or rest and a note. Tapping an existing vacation or rest day opens it for editing or deleting. This month's entries are listed below the calendar.
  - **Backup:** a status card (backed up or not), Export and Import buttons with icons, and a "Your data" summary.
- New file: `js/ui.js` (small shared helpers: date text, popups, status dots). Rewritten: `js/tabs/today.js`, `sessions.js`, `weekly-plan.js`, `calendar.js`, `backup.js`, `index.html`, `css/style.css`. `sw.js` lists `js/ui.js`.
- **Smaller fonts (user feedback):** all text is about 12% smaller (page base size 14px instead of 16px, body text 13px). Text typed into input boxes stays 16px so iPhone Safari does not zoom in.
- **Smaller set-log boxes (user feedback):** reps, weight and time boxes on Today use 14px text and slightly shorter rows. To stop iPhone Safari zooming in when one is tapped, `index.html` adds `maximum-scale=1` to the viewport setting. On iPhone, pinch-to-zoom still works.
- **Neon dark mode (user's choice, from palette mockups):** light mode keeps the teal look; dark mode now uses the "neon sport" colours (near-black with a lime accent). Only the dark colour variables in `css/style.css` changed.
- **Set boxes resized (user's request):** on Today the unit (kg, lb, km, level) moved from inside each box to a small Reps / kg / Time label row above the sets. Reps and weight boxes fit 3 digits (and values like 66.98); the m:ss time box takes the remaining width and fits 10:30 even on a 312px-wide screen. The stylesheet link carries a version tag (`style.css?v=5`) so browsers fetch the new copy.
- **Offline copy no longer hides updates:** `sw.js` now always asks the server whether a file changed (`cache: 'no-cache'`) before using it, so a new stylesheet shows on the next reload. Cache version bumped to v4.
- **Theme switch (user's request):** a small sun button at the top of the User tab. Each tap moves Auto (follow the iPhone) → Light → Dark. The choice is a setting of the phone, kept in the browser (`localStorage`), not in the database, so backups do not carry it. New file `js/theme.js`; a one-line script in `index.html` applies it before the page draws.
- **Extra exercise for today (user's request):** an **Add exercise for today** button below the session's exercises opens a picker of the exercise library. The chosen exercise opens with 2 set rows and is logged in the same workout, without changing the session. It shows an "Extra" tag and does not count in the session's progress bar. If no set is saved for it, it is not kept: it goes when the app is reopened. No database change: `set_logs` can already hold any exercise. New query `loggedExerciseIds` in `js/data/log-data.js`.
- `sw.js` cache version bumped to v3 (new file `js/theme.js`).
- Tested in a phone-sized browser: all 7 test pages still pass (162 of 162), plus a click-through of every screen in light and dark mode with no errors.

Still to do in Phase 6 (needs the user): create the GitHub repository and turn on Pages, install on the iPhone, and log a real workout there.

## Publishing setup (11 December 2026)

- `publish.cmd`: builds a history-free `gh-pages` branch from the last commit, leaving out `CLAUDE.md`, `tests/` and the script itself, and pushes only that branch to GitHub. master is never pushed.
- `CLAUDE.md` is no longer tracked by Git (added to `.gitignore`, removed from the index with `git rm --cached`). The file stays in the folder.
- README: deploy steps for https://github.com/somnathhzr-design/Exercise-tracker and why publishing an update does not touch the data on the phone.
- Decided by the user: GitHub Pages with a public repository; keep `CLAUDE.md` and the test pages off GitHub.

## UI review polish (13 December 2026)

Applies every item in `UI-REVIEW.md`. Display only: no database tables, saved records or migrations change.

1. **Colours** (`css/style.css`): light `--text-2` `#4b5260`, `--text-3` `#5f6672`; dark `--text-3` `#8f97a8` (changed in both dark blocks, the manual Dark one and the Auto one). New `--accent-ink` (`#0a6558` in light) for teal text on the soft teal tint. Stylesheet link bumped to `?v=6`.
2. **Week strip** (`index.html`): moved under the date heading.
3. **Alignment and wrapping** (`css/style.css`): "Log a workout" heading lines up with the list below it. The day card text keeps at least 150px, so "Nothing planned" stays on one line and the "Mark as rest" button moves to its own line on narrow phones. Card text uses the secondary grey.
4. **Dot shapes** (`css/style.css`): workout = solid green, planned = blue ring, missed = solid red, vacation = amber bar, rest and other days = faint grey dot. No legend on Today.
5. **Icons and labels** (`js/tabs/today.js`, `css/style.css`):
   - Every exercise icon keeps the same soft circle. Logged sets now show a small ✓ badge instead of a filled circle. The circle on the open (tinted) row is now white, so it no longer disappears into the tint.
   - The add-set button reads "+ Set".
   - A one-line hint, "✓ saves a set. After saving, the bin deletes it.", shows under the set rows until the first set is saved. Whether it has been seen is kept per phone in localStorage, not in the database.
   - The time placeholder reads "mm:ss".
6. **Progress bar track**: `#dfe3e8` in light mode (new `--track` variable).

Checked: Today test page 17 of 17 passed; Today screens checked at 312px in light and dark.

## Session name on planned days (13 December 2026)

- Today: on a planned day, the card under the week strip now shows the planned session name (several sessions are joined with " + "), with the session's icon on a teal circle. Missed days still show "Missed". Display only, no database change. Stylesheet bumped to `?v=7`.

## Session name on every day + "new version ready" bar (13 December 2026)

- Today: the card under the week strip now names the day's session(s) on every kind of day: "Push" on planned days (also before tracking started, which showed no card), "Missed: Push", "Trip: Push", "Rest day: Push" when a workout is logged on a rest day, and "Push" on a day with nothing planned once a session is chosen. Long names stay on one line.
- New `version.json` and `js/version.js` (same version text in both; change both at every publish). New `js/update-check.js`: when the app opens or comes back to the screen it reads version.json straight from the server, and if it is newer than the running copy a bar says "A new version is ready" with a Reload button. The Backup tab shows "App version …" at the bottom.
- `sw.js`: never caches version.json; lists the two new files; cache name v5.
- Display only, no database change. Stylesheet bumped to `?v=9`.

## Progress tab (13 December 2026)

What was built (from PROGRESS-PLAN.md, after the mockup was approved):
- A new **Progress** tab, second in the tab bar (Today, Progress, Sessions, User, Backup), with a Consistency / Strength switch.
- **Consistency:** This week and Last 4 weeks (done ÷ planned), weekly bars for 12 weeks with a ring for each extra workout, and done ÷ planned by weekday. Tap a bar to see that week's numbers.
- **Strength:** exercise picker (archived exercises included), 4 wk / 12 wk / All (default 12 wk), all-time records with the date first reached, a top weight line (solid) and e1RM line (dashed) with record rings, and volume bars. Distance exercises show distance per day; difficulty exercises show the top level. Tap a point or bar to see its numbers.
- `js/data/progress-data.js` (read-only queries), `js/charts.js` (plain SVG charts, no library), `js/tabs/progress.js` (the screen), styles at the end of `css/style.css`.
- `tests/progress-test.html`: 23 checks for the counting rules and the strength numbers.
- No database change: nothing new is stored, every number is calculated when the tab opens.
- Offline list (`sw.js`) updated with the new files; app version 2026-12-13.4.

Decisions made by the user (13 December 2026):
- Consistency is counted per day. Done = a workout on a planned weekday; missed = an auto rest day not inside a vacation; a workout on any other day is extra and stays out of the percentage.
- e1RM uses the Epley formula, weight × (1 + reps ÷ 30), from sets of 5 to 12 reps only (a fixed rule). Top weight, max reps and volume use every set.
- The day grid from the first mockup was dropped; a By weekday card was added instead.

## Single-day session swap (13 December 2026)

What was built:
- **Today:** a **Swap** button on the day card replaces today's planned session(s) for today only. It opens a popup listing your sessions: tick one or more (the number shows the order), then Save. "Reset to weekly plan" removes the swap. A swapped day shows a "Swapped" tag beside the session name. The weekly plan is never changed.
- **No database change.** The choice is held in memory (a plain variable) until the first set is saved, which stores the chosen session in `workout_logs.session_id`, exactly like normal logging. After that the Swap button is gone. If the app closes before the first set, the choice is lost and the weekly plan shows again.
- On later days the swap is read from `workout_logs`: on a planned day, a logged session that is not in the weekly plan can only come from a swap, so only the logged sessions are shown (the swapped-out session is not shown as 0 of 3).
- `js/data/swap-data.js` (new): `canSwap`, `saveSwap`, `resetSwap`, `getSwap`, `plannedForDay`. `js/tabs/today.js` uses `plannedForDay` for the day's sessions. Day status and Progress are unchanged: they count by day, so a workout on a swapped day counts as done.
- `tests/swap-test.html`: 14 checks.
- `sw.js` lists `js/data/swap-data.js`, cache v7. Stylesheet `?v=11`. App version 2026-12-13.5.

Decisions made by the user (13 December 2026):
- Swaps are for **today only**: not past days, not future days. Navigation is unchanged.
- No new table: hold the choice until the first set, then it is saved with the workout.
- No swap or reset once any set is logged today (deleting every set of the day unlocks it again).
- Only a day with sessions planned can be swapped. Rest weekdays, manual rest and vacation days keep "Log a workout" (counted as extra). A swap must pick at least one session.
- A choice made but never logged is not kept (losing it is fine): the weekly plan applies, and the day counts as missed under it if nothing is logged, as before.

Checked: all test pages pass (schema 45, persistence 16, user 18, plan 14, calendar 29, library 23, today 17, progress 23, swap 14). Today and the Swap popup checked at 312px in light and dark, including after the first set and after reopening the app.

## Today page: fixed headers, workout at the top, focus rules (16 December 2026)

Built from `TODAY-PAGE-PLAN.md` (approved 15 December).

What was built:
- **Fixed headers (section 1):** on Today, everything from the date down to the sets-done progress bar stays at the top while the exercise list scrolls under it. On Progress (Consistency, Strength), Sessions (Sessions, Exercises) and User (Me, Week plan, Days off) the tab names stay at the top. Done with `position: sticky` in `css/style.css` (`.today-head`, `.sticky-tabs`); `index.html` only wraps those blocks in a `<div>`. No parent uses `overflow: hidden`, so sticky works.
- **Selected workout at the top (section 2):** choosing a workout (a session tab, or a session from "Log a workout") scrolls the page so its exercise list starts just below the fixed block.
- **Focus rules (section 3):** choosing a workout opens the first exercise that still has pending sets and puts the cursor in its first pending set: the reps box for weight exercises, the time box for the others (distance, level). If every exercise is done, nothing opens and the focus does not change. Ticking ✓ on a new set moves the cursor to the next pending set of the same exercise; after the last pending set the cursor stays where it is, and it never jumps to another exercise.
- **Tab bar hidden while typing (section 3b):** while any input field has focus, the bottom tab bar is hidden; it comes back when the field loses focus. Only its visibility changes (`js/app.js` adds a `typing` class to the page; CSS hides the bar).

Unchanged (section 4): the data layer, database and saved data; untick (bin) and editing a saved set; the popup sheets; the tab bar's position, contents and buttons.

Technical notes:
- To let the iPhone open the keyboard, the cursor must move inside the tap. So after ✓ the set is written to the database, the screen is redrawn and the cursor moved first, then the copy to the phone's storage is saved (before, the storage save came first). The saved data is the same. If the storage save fails, the error message shows as before.
- Editing an already saved set and tapping ✓ saves it as before and does not move the cursor.
- "Next pending set" means the next empty set line below the ticked one; if there is none below but one above is still empty, the cursor goes there.
- Stylesheet `?v=12`. App version 2026-12-16.1 (`js/version.js` and `version.json`). No new files, so `sw.js` is unchanged.

Checked: at 312px in Chrome, light and dark: the Today block stays fixed while scrolling, Progress tab names stay fixed, choosing a workout focuses the first pending reps box (weight) or time box (cardio), ✓ moves to the next set, the last ✓ and the bin leave the focus alone, a done exercise is skipped, and the tab bar hides while typing and returns on leaving the field. Today (17) and swap (14) test pages pass. Still to check on the iPhone: the keyboard opens when a workout is chosen and after ✓.

### Follow-up after the iPhone test (16 December 2026)

- On the iPhone, choosing a workout did nothing visible: on a day with one session there are no session tabs, so you choose by tapping an exercise. Now **tapping an exercise** also follows the plan's rules: the exercise moves up to just below the fixed block, and the cursor goes into its first pending set (reps for weight exercises, time for the others). If all its sets are done, the focus does not change. Near the end of the list, an empty spacer below the list (`#today-spacer` in `index.html`) adds room so the last exercises can reach the top too.
- The tab bar now also comes back when the box being typed in disappears (for example, when you close the exercise row). Before, it could stay hidden.
- App version 2026-12-16.2.

### "+ Set" button (16 December 2026)

- **"+ Set" adds a set only when every set line of that exercise is saved.** If a planned or added set is still empty, "+ Set" adds nothing and moves the cursor to the first empty set instead.
- **After "+ Set" adds a set, the cursor goes into it**: the reps box for weight exercises, the time box for the others. This happens inside the tap, so the iPhone opens the keyboard.
- App version 2026-12-16.3.
