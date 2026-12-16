# Workout Tracker

A personal workout tracker that runs in Safari on iPhone as a Home Screen app.
Plain HTML, CSS and JavaScript. The data is stored in SQLite inside the browser, using sql.js. There is no server.
The full brief is in [CLAUDE.md](CLAUDE.md), and the change history is in [CHANGES.md](CHANGES.md).

## Run it on your PC (for testing)

Browsers refuse to load the SQLite engine (`.wasm` file) from a page opened by double-clicking.
The page must be served from a small local web server. This uses Node.js:

1. Open Command Prompt in the `Exercise-Tracker` folder.
2. Run: `npx http-server -c-1`
   (The first time, npx asks to download `http-server`. Answer `y`. `-c-1` turns off caching so you always see the latest files.)
3. Open the address it prints, usually http://127.0.0.1:8080
4. Press Ctrl+C in Command Prompt to stop the server.

`http-server` is a testing tool only. It is not part of the app, and it is not deployed.

### Try it on the iPhone before publishing (optional)

The iPhone can open the app from your PC while both are on the same Wi-Fi:
1. Start the server as above. It prints more than one address. Use the one that starts with `192.168.` (or `10.`), for example http://192.168.1.20:8080
2. Open that address in Safari on the iPhone. Windows may ask once whether Node.js may accept network connections: allow it on private networks.
3. This copy keeps its own data, separate from the GitHub Pages copy later. Offline support does not work here (browsers allow it only on `https://` addresses). It is fine for a look and a test workout.

## Deploy to GitHub Pages

GitHub Pages serves the files in a GitHub repository as a website, for free. Only the app's code goes there. Your workout data never leaves the phone.

Repository: https://github.com/somnathhzr-design/Exercise-tracker (public, because free Pages needs a public repository). App address: https://somnathhzr-design.github.io/Exercise-tracker/

What is uploaded: only a `gh-pages` branch built by `publish.cmd`. It has no history and leaves out `CLAUDE.md`, the `tests` folder and `publish.cmd` itself. The local `master` branch, with its full history, is never pushed. `CLAUDE.md` is also no longer tracked by Git (it is listed in `.gitignore`), but stays in this folder.

One-time setup (done 11 December 2026):
1. `git remote add origin https://github.com/somnathhzr-design/Exercise-tracker.git`
2. Run `publish.cmd`. The first push opens a browser window to sign in to GitHub.
3. On github.com: repository **Settings**, then **Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**, choose branch **gh-pages** and folder **/ (root)**, and press **Save**.

To publish later changes: commit them on master, then run `publish.cmd` (double-click it, or type `publish` in Command Prompt in this folder). GitHub updates the site within a few minutes.

**Your data is safe when you publish.** The data lives in the phone's browser storage for the app's address, not in these files. As long as the address stays the same, an update only replaces the code. The installed app picks up the new code the next time it is opened with a connection. Removing the app from the Home Screen, clearing Safari's website data, or changing the address would lose it, so keep exporting backups.

## Install on iPhone

1. Open the GitHub Pages address in **Safari** (not another browser).
2. Tap the **Share** button, then **Add to Home Screen**. Keep the name "Workouts" or change it, and tap **Add**.
3. Open the app from the new Home Screen icon. It opens full screen, without Safari's address bar.
4. From now on, always use the Home Screen icon. The Home Screen app and a Safari tab keep **separate data** (see the iPhone note under Back up your data).

After the first open with a connection, the app also opens with no signal. Its files are kept by `sw.js` (see below). Your data is always on the phone either way.

**How offline works (sw.js):** a *service worker* is a small script the browser keeps beside the app, between the app and the network, a bit like a cache in front of a table. It uses "network first": when online it fetches the latest files and refreshes its saved copy; when offline, or when the network takes more than 3 seconds, it uses the saved copy. It never touches the database.

## Back up your data

Your data is stored only inside the browser, in IndexedDB. Nothing is sent to any server. Browser storage can be cleared (for example by clearing website data), so **export a backup regularly**. The app shows a reminder when your last export was 7 or more days ago.

- Export, Import and Undo are on the **Backup** tab.
- **Export:** tap **Export backup**. On iPhone the Share sheet opens: choose **Save to Files**. On a PC the file downloads. The file is named `workout-tracker-YYYY-MM-DD.sqlite`. It is a normal SQLite database, so you can also open it in any SQLite tool (for example DB Browser for SQLite) to query it.
- **Import:** tap **Import backup** and choose a `.sqlite` backup file. The app checks the file first. It must be a SQLite file that passes an integrity check, comes from this app, and is not from a newer app version. It then asks you to confirm, because import **replaces all current data**.
- **Undo last import:** before an import replaces your data, the app keeps one safety copy. **Undo last import** brings it back once.

**iPhone note:** the Home Screen app and a normal Safari tab keep separate storage. Once the app is installed, use only the Home Screen icon. To move data between them, export from one and import into the other.

## Tests (desktop browser)

With the local server running:
- http://127.0.0.1:8080/tests/schema-test.html checks the database structure and rules.
- http://127.0.0.1:8080/tests/user-test.html checks unit conversions and the profile and body-metrics rules.
- http://127.0.0.1:8080/tests/plan-test.html checks the weekly plan rules.
- http://127.0.0.1:8080/tests/calendar-test.html checks vacations, rest days and the day status rules.
- http://127.0.0.1:8080/tests/library-test.html checks the exercise library, sessions and icon suggestions.
- http://127.0.0.1:8080/tests/today-test.html checks the catch-up, workout logging and the day plan.
- http://127.0.0.1:8080/tests/persistence-test.html checks saving, reloading, export and import. It uses a separate test storage area. Its "Add sample row" button is the only part that writes to the real app data.

## App icon

`icons/` holds the Home Screen icon in three PNG sizes (180, 192 and 512 pixels). It is the Lucide "dumbbell" drawing in white on a teal background, made for this project, so the Lucide license above covers it. `manifest.webmanifest` tells the phone the app's name, icon, colours and that it opens full screen.

## Third-party files and licenses

| Library | Version | Files in this project | License | License text |
|---|---|---|---|---|
| sql.js (SQLite for the browser) | 1.17.0 | `vendor/sql.js/sql-wasm.js`, `vendor/sql.js/sql-wasm.wasm` | MIT | [vendor/sql.js/LICENSE](vendor/sql.js/LICENSE) |
| Lucide icons (lucide-static) | 1.90.0 | `vendor/lucide/sprite.svg`, `vendor/lucide/tags.json` | ISC, plus MIT for icons derived from Feather | [vendor/lucide/LICENSE](vendor/lucide/LICENSE) |

**Lucide license, verified 11 December 2026:** the LICENSE file in the Lucide repository
(https://github.com/lucide-icons/lucide/blob/main/LICENSE) states that Lucide is under the **ISC License**,
and that a listed set of icons derived from the Feather project is under the **MIT License** (Copyright (c) 2013-present Cole Bemis).
That is why sources disagree. Both licenses are permissive. The exact text was copied unchanged into `vendor/lucide/LICENSE`.

**sql.js license:** MIT, copied unchanged from the sql.js package into `vendor/sql.js/LICENSE`.
Source: https://github.com/sql-js/sql.js
