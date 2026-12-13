# LockedIn v0.1

A private, local-first gym log. No account or paid service is required for this build. No workout records are sent to any server. Automatic cloud sync is not implemented yet.

## Run on Windows
1. Extract the ZIP into a folder.
2. Install Python 3 (if not already installed). Open the extracted LockedIn folder in VS Code, then Terminal > New Terminal.
3. Run `python -m http.server 8000` (or `py -m http.server 8000`).
4. Open http://localhost:8000 in your browser. Leave the terminal running while testing. Ctrl+C stops the server.

No npm install or build step is required. Use the same browser and address to keep the same local records.

## Install on iPhone
The app needs an HTTPS host for its offline service worker on iPhone. A local Windows HTTP server is suitable for desktop testing, not the final offline iPhone installation. You can deploy this folder as a static site using a free-tier provider (e.g. GitHub Pages with a public source repository, or another static host). The hosted app shell may be public, but workout data is stored in each browser, not in the repository. Do not upload personal JSON or CSV backups to the host. A private-source hosting configuration is a separate step.
Open the resulting HTTPS address in Safari, use Share > Add to Home Screen, and open the installed app online once before trying offline. Test airplane mode before relying on it. Export/import a JSON backup to transfer existing desktop records to iPhone. Host availability and terms may change.

## How to use
- Workout: choose Upper or Lower, or an empty session. Edit per-set weights and reps, tap the checkmark, and the rest timer begins. Add/remove exercises or sets on the fly. Finish saves completed sets only.
- Pull ups: enter 0 kg for unweighted, or added weight for weighted pull ups. Bodyweight itself is excluded from external volume. Assisted pull ups are not supported.
- Settings: change exercise defaults (sets, rep range, rest time, weight increment), create exercises, and assign them to routines. Your original prescribed reps are initially fixed targets (min=max), not invented ranges. Rest defaults to 120 seconds and increments to 2.5 kg; change them to suit your equipment.
- Progress: choose an exercise, date window and metric. Percentage compares the earliest and latest logged sessions within the window; max weight/reps need not occur in the same set. Estimated 1RM is Epley (actual weight for 1 rep), omitted for bodyweight exercises. Chart dots have browser tooltips; detailed records appear below.
- History: view sessions and calendar, edit/delete workouts or log a past workout by changing its date. Past workout duration defaults to time spent logging unless edited afterward.
- Analytics: rolling 7-day totals, new estimated-strength PRs (or rep PRs for bodyweight exercises), primary muscle counts, weekly streak and bodyweight records. No secondary muscle double-counting.
- Backups: JSON includes routines, exercises, workouts and bodyweight. CSV opens in Excel. Restore replaces local data. Keep backups private and export regularly; browser storage can be lost when data is cleared or evicted. No background rest notification or audio alarm is implemented.

## Source files
- index.html: page skeleton.
- style.css: responsive dark/neon lime interface.
- app.js: state, routines, exercise editor, workout recording, localStorage persistence, timers, charts, analytics and export.
- manifest.json: installable app name, icon and display mode.
- sw.js: caches the app shell for offline use after HTTPS/localhost loading.
- icon*.png: home-screen icons.

## Technical decision
This initial build uses plain HTML, CSS and JavaScript rather than the proposed React/TypeScript stack, to make the first runnable version dependency-free and easier to inspect. localStorage is used instead of IndexedDB; it is sufficient for modest personal data, but has a quota and is not a permanent backup. Migration to IndexedDB and authenticated cloud sync should be planned before long-term reliance. Do not treat this build as fully tested production software.
