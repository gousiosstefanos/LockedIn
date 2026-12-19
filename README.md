# LockedIn

A personal training log built with plain HTML, CSS and JavaScript. It stores a local copy of workouts, routines, goals and body measurements and syncs them to the configured Supabase account when online.

## Run locally

The app expects a configured Supabase project, a sign-in account and the existing per-user `gym_data` table. The browser uses the project URL and publishable key in `cloud-config.js`. No database changes are needed for goals, routines, RIR or measurements. They are stored in the same JSON record.

From this directory, run `python -m http.server 8000 --bind 127.0.0.1` and open `http://127.0.0.1:8000`. Keep using the same address and browser to access that browser's saved data. No package installation or build is needed for the app.

On iPhone, open the HTTPS deployment in Safari and use Share → Add to Home Screen. Launch it online and sign in first. Give the service worker time to cache the files, then close and reopen the app before testing airplane mode. Rest alerts use browser audio and vibration where available. Keep the app in the foreground for alerts. It does not schedule lock-screen or background notifications.

## During a workout

- Start a routine or an empty session. Tap an exercise to expand it. Completing its final set opens the next unfinished exercise.
- Enter a weight with a comma or a dot, or use the minus and plus buttons for the exercise's configured increment. For pull-ups, enter only added weight and use zero for unweighted sets.
- Tap a set number to change its type, record optional reps in reserve (RIR) from 0 to 10, or remove it. Undo is available briefly after removal. Use **+ Warm-up** to insert a warm-up before the working sets.
- **Notes** shows the last note and today's editor. **Swap** replaces an exercise for this session only. **More** moves or removes an exercise.
- Finish to save completed sets and see a summary. Reopen summaries in History. Edit a workout to correct the date or duration. To enter a past session, select **Log a past workout** in History and change its date.

## Reading progress

**Statistics → Overview** shows the last seven days, weekly streak, personal records, goals, possible plateaus and sets by primary muscle. **Exercise** includes charts and session records. **Body** tracks bodyweight in kilograms and arm, chest, waist and thigh measurements in centimetres.

- Completed warm-ups appear in History and exports. Only working sets count toward progression, volume, goals and records. Older sets without a warm-up flag count as working sets.
- Equal loads and set counts are compared using total reps. With equal reps, a consistent change in load is compared directly. Mixed changes are marked “Changed”. Session volume is compared with the last workout from the same routine with matching exercises and working-set counts.
- Each exercise's first session establishes a baseline. Later sessions can set separate records for max weight, max reps in a set, external volume and estimated 1RM. Max weight and reps can come from different sets. Estimated 1RM uses Epley except for single reps and is omitted for bodyweight exercises.
- A training goal requires both weight and reps in a single working set. Saved history counts. A possible plateau means the last four sessions used the same sequence of weights and none of the last three beat the first session's total reps.
- In Settings, create routines, reorder exercises and search the exercise library by name or muscle. Deleting a library exercise removes it from routines but keeps its saved history and any active session.

## Data and backups

The sync indicator opens Settings. If the device and cloud have both changed, export both versions before choosing one. Conflict resolution replaces a full version. Sign-out leaves the device copy in browser storage.

Export a private JSON backup regularly. Restoring replaces the local dataset, clears the rest timer and can sync to the cloud. CSV exports workout sets, including set type and RIR. The sound and vibration preference is local to the device.

## Development checks

- `node --test tests/training.test.cjs` runs the calculation tests with Node.js.
- `node tests/browser.cjs` runs an optional mobile browser check with Playwright and installed Chrome. It uses a fresh browser context with simulated cloud responses and sample data. Set `CHANNEL=msedge` to use Edge instead.

The app shell cache list is in `sw.js`. Include new client files there and change the cache version when shipping an update.
