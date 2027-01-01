# LockedIn

LockedIn is a mobile-first strength training log. Build a routine, record sets between rests and use your training history to decide what to try next. The app saves your session in the browser so you can keep training offline and sync with Supabase when you reconnect.

[Open LockedIn](https://lockedin-two-xi.vercel.app/) (invite only) · [Try it locally](#local-preview) · [Set up a deployment](#deployment) · [Run the tests](#development)

| Tab | What you can do |
| --- | --- |
| **Workout** | Check this week's progress, [pick a routine](#routines-and-exercises), resume a session or [log your first workout](#first-workout). |
| **Statistics** | Explore [training volume](#how-load-is-calculated), personal bests, weekly streaks, exercise goals and body measurements. |
| **History** | Browse the monthly calendar or yearly heatmap, revisit summaries and [correct past workouts](#review-or-correct-a-workout). |
| **Settings** | Manage exercises, [Coach](#lockedin-coach), [timers and notifications](#rest-and-notifications), [sync and backups](#sync-and-backups). |

## Local preview

To try LockedIn without an account, run this from the repository root with Node.js. No package install or build is required.

```sh
node tests/preview.cjs 127.0.0.1
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) and look for **Local preview**. Choose **Explore starter routines** or **+ Empty workout**. Stop the server with Ctrl+C.

The [preview server](tests/preview.cjs) keeps a separate browser log and disables sign-in, cloud requests, service workers and push notifications. Use the same browser and address to return to your log.

If the address is busy, try `127.0.0.2` in both the command and URL. To preview on a phone over a trusted network, use your computer's LAN IPv4 address in both places.

## First workout

1. **Set your weekly goal.** On a new account, sign in online, choose a goal (three workouts by default) and optionally enter your bodyweight in kilograms. Returning users and local previews go straight to **Workout**.
2. **Choose a starting point.** Use **Explore starter routines**, build a plan with **+ Create routine**, or choose **+ Empty workout** and add exercises as you go.
3. **Log a set.** Expand an exercise, enter the weight and reps, then tap the checkmark. For bodyweight movements, enter only the added weight. Use zero for an unweighted set. For timed exercises, enter whole seconds or tap **Start stopwatch** and then **Stop & complete**.
4. **Save your session.** Tap **Finish workout**. If any sets are unfinished, LockedIn asks before leaving them out. The summary shows your totals, records, goals reached and suggestions for next time. To reopen it, expand the workout in **History** and tap **Summary**.

### Install and train offline

On iPhone, open the HTTPS app in Safari and choose **Share → Add to Home Screen**. Launch the installed app online, sign in and let the service worker cache the files. Close and reopen it before trying airplane mode. Stay signed in to access your saved log offline.

## Routines and exercises

New logs start with **44 exercises** and no saved routines. Find **Explore starter routines** on the empty Workout screen or under **Settings → Routines**. Plans matching your weekly goal appear first. The schedules are examples and leave your goal unchanged.

| Starter plan | Days per week | Routine order | Estimated time per workout |
| --- | --- | --- | --- |
| Full Body | 2–3 | Full Body A, Full Body B | 40–55 min |
| Upper / Lower | 4 | Upper A, Lower A, Upper B, Lower B | 50–65 min |
| Push / Pull / Legs | 3 or 6 | Push, Pull, Legs | 45–60 min |
| Upper / Lower + PPL | 5 | Upper A, Lower B, Push, Pull, Legs | 45–65 min |

Expand a routine to inspect its sets, ranges and rest times. **Swap** replaces an exercise in place. **Customize** opens the editor. Select the routines you want and tap **Add**. Previously added routines and matching names start unchecked. Selecting one again creates a copy. You choose the starting weights.

### Build or edit a routine

- Select exercises in workout order, then choose **Review routine**. Search by name or filter by muscle. **+ Create exercise** saves the exercise to your library immediately, even if you later close the draft.
- Drag a handle to reorder exercises, tap it for move controls or use the arrow keys. Tap an exercise to customize the sets, set types, rep or time range, rest and weight step for this routine. **Use exercise defaults** clears the override.
- To make a superset, place the exercises next to each other. On the second exercise, open **⋯** and choose **Superset with** the preceding exercise. LockedIn alternates exercises and starts rest after the round. Reopening the app mid-round brings you back to the next exercise in the superset.
- Tap **Save routine**. Use **Preview** on its Workout card to check the plan before you start. The pencil opens the editor. Deleting a routine preserves saved workouts and active sessions.

Under **Settings → Exercise library**, choose a weighted, bodyweight or timed exercise. **Advanced options** includes equipment notes, up to three secondary muscles and exercise-specific settings such as the weight step or percentage of bodyweight lifted. Deleting an exercise removes it from routines but preserves its history and any active session. LockedIn saves a local backup of your log before removing the exercise. If the backup fails, you can cancel or choose **Delete anyway**.

### Rotate routines

Add two or more starter routines together and choose **Enable rotation**, or open **Settings → Training → Routine rotation**. Turn on the switch to rotate through all routines with exercises in list order. You need at least two. Tap the **Routine rotation** title to expand the list. Check at least two routines and drag or tap the handles to reorder them. You can also tap **Up next** on the Workout screen to edit the same list. Both views save changes automatically.

**Up next** highlights the next routine. **Skip** advances without logging a workout. Finishing a routine with a working set moves the rotation to the one after it, even when you train out of order. Days off, unrelated workouts and History edits leave your place unchanged. The order and position sync with your log. Rotation turns off if fewer than two eligible routines remain.

## During a workout

The **Previous** column shows earlier results. Tap a value to type it, or use **−** and **+**. Weights accept a decimal comma or point. Completing a normal or failure set on a weighted exercise fills blank weights in later normal and failure sets, preserving existing entries including zero.

Tap a set number to change its type or remove it. **+ Set** appends a normal set. **Insert warm-up before working sets** adds a warm-up without using a planned working set.

| Set type | Counts toward goals, volume and records | Used for Coach targets |
| --- | --- | --- |
| Normal | Yes | Yes |
| Warm-up (W) | No | No |
| Failure (F) | Yes | Yes |
| Drop set (D) | Yes | No |

Failure sets record zero reps in reserve (RIR). For drop sets, enter the reduced weight you lifted. Coach uses the set numbers you see in the workout. Drop sets count toward numbering and are excluded from target scoring. Timed working sets contribute seconds and have their own records. Coach suggests targets for weighted and bodyweight exercises only.

- **History** compares up to three recent sessions and shows all-time bests. **Notes** shows your last note and today's entry. Use **More → Equipment notes** to save details like seat height for future sessions.
- **Swap** lists same-muscle alternatives first. Drag exercises to reorder them or use **More** to remove an exercise or link it to the next one. These changes apply to the current session.
- **Details** edits the workout name and date. The **Undo** arrow restores the latest workout edit and its timer, including any automatic weight fill. Reloading, saving or discarding the session clears undo history.
- **Save as routine** creates a separate routine from a custom or modified workout. It appears in the summary when exercises, order, sets, types, supersets or plan settings differ. Changing only weights, reps, times or notes leaves it hidden. Deleted exercises are skipped and each exercise keeps up to 30 sets.

### Rest and notifications

When you complete an exercise, LockedIn opens the next unfinished one. The rest timer clears after the final set. Use **−15s**, **+30s** or **Dismiss** during rest. After the countdown, **Extra rest** shows time past the deadline.

**Settings → During workouts → Rest timer** controls the timer, default rest (two minutes), sound and vibration. Custom exercise durations take priority. **Keep screen awake** and **Completion sounds** have separate switches.

The signed-in app offers two independent switches under **Settings → Notifications**. Both require notification permission, connectivity and the [push backend](#optional-push-notifications). On iPhone, use the Home Screen app on iOS 16.4 or later.

- Turn on **Background notifications** for a rest alert when you switch apps or lock the screen. Returning before expiry cancels the pending alert so the in-app alert can take over.
- Enable **Workout reminders** after your first workout. Each enabled device can receive a reminder around 18:00 in its last reported time zone, 14, 30 and 60 calendar days after the latest synced workout. A newer synced workout resets the schedule.

Turn reminders off or sign out to stop them on that device. Reopen the app online to finish pending changes. Delivery can be delayed or silenced, and a notification already in transit may still arrive.

## Progress and history

### Deload workouts

Open **Details → Deload workout** during a session, or edit a saved workout in **History**. To tag new sessions automatically through Sunday, tap the workout count on **Workout** and enable **Deload week**. Existing workouts keep their tags. You can override the default for any session.

In **Statistics → Exercise**, blue bands mark deloads. Tap a point to inspect it or select **Hide deloads on chart** to compare regular sessions. Deloads still count toward volume, weekly goals and records. LockedIn Coach skips them for targets and plateau detection, and your next workout uses the last regular session for previous sets.

### LockedIn Coach

Coach uses your saved sets, rep range and weight step to calculate optional targets locally. It never edits your sets. A checkmark appears when you meet a target and updates if you correct the set. The summary counts targets reached across the workout and shows up to three suggestions for next time.

For example, with **3 × 8–12 reps** and a **2.5 kg** step, finishing all three sets at 40 kg × 12 can prompt a target of **42.5 kg × 8 or more on set one**. Once all sets reach 12 again, Coach can advance the next set. For mixed weights, it looks for the earlier steps in your history. If every set reached failure, repeating the weights is also an option.

Coach can suggest retrying a missed minimum, returning to a recent average or adding a rep. An exercise appears under **Possible plateaus** when the last four sessions used the same sequence of weights and none of the last three beat the first session's total reps.

**Settings → Training → LockedIn Coach** toggles targets, suggestions and plateau alerts together. The preference syncs with your log. Records, goals and comparisons remain available.

### Statistics

- **Overview** starts with this week's training summary. Choose **Week**, **Month** or **Year**, then use the arrows or tap the date to jump to a period. **Today** returns to the current period.
- **Exercise** charts strength, load, reps, volume or timed work. Tap or drag to inspect a point and choose **Open workout** to see the session. With a keyboard, use the arrows and Enter. LockedIn remembers your exercise selection on this device.
- **Body** tracks bodyweight in kilograms and arm, chest, waist and thigh measurements in centimetres. Background sync keeps unfinished entries in the form. Tap **Save measurements** to log them.

**Weekly streaks.** Tap the workout count beside **This week** on Workout or choose **Overview → Sets by muscle → Targets**. Each Monday–Sunday week that meets your goal extends the streak. A missed week resets it on Monday. Goal changes apply from the current week onward. A workout needs at least one completed working set to count. Warm-up-only sessions stay in History and contribute to logged time.

**Muscle targets.** Each working set counts once for its primary muscle. Enable **Include secondary muscle estimates** to add half a set per secondary muscle, including for past workouts. The muscle panel has its own period selector. Month-to-date counts are shown as a weekly average.

**Exercise goals.** Choose **+ Goal** in Overview. A goal of 50 kg × 8 requires at least 50 kg and eight reps in the same working set. The app shows your best reps at that weight or higher and your heaviest set of at least eight reps. Replacing or removing a goal archives its result.

**Records.** The first eligible session establishes a baseline. Later sessions can set separate records for weight, reps, volume and estimated one-rep max (1RM), or longest set and total time for timed work. Each improvement counts, even if you break the same record twice in a week.

**Comparisons.** With matching weights and set counts, LockedIn compares total reps. With matching reps, it checks whether the weights moved consistently up or down. Mixed changes appear as **Changed**. Session volume comparisons require the same routine, exercises and working-set counts.

### How load is calculated

- **Training volume** adds up weight × reps across working sets. Three sets of 10 at 20 kg contribute 600 kg. Timed work is reported separately in seconds.
- **Bodyweight exercises** use the latest bodyweight on or before the workout date. The load is the exercise's configured share of bodyweight plus any added weight. Push-ups default to 70%, hanging leg raises to 30%, and pull-ups and dips to 100%. Changing the percentage recalculates past sessions.
- **Missing bodyweight** leaves only the added kilograms in the total. LockedIn marks the volume incomplete and skips affected volume comparisons, trends and records. Add a dated entry in **Statistics → Body** to fill the gap.
- **Estimated 1RM** uses the actual load for a single rep and the Epley formula for higher reps. Bodyweight exercises show estimated extra kilograms above the bodyweight portion. **Relative strength** divides the estimated total 1RM by dated bodyweight.

### Review or correct a workout

**History → Month** shows the latest three workouts for the selected month. Swipe between months, tap a highlighted date or open the full month grouped by week. Expand a workout to see its sets, reopen the summary, edit it or delete it.

Use **Log a past workout** to backfill a session. Choose the date and optionally enter its duration in minutes. Automatic timers stay off and zero-duration entries are excluded from average workout duration. **Year** shows a heatmap, workout count, weekly average and busiest months.

## Sync and backups

LockedIn keeps the log, last synced version and recovery copy in IndexedDB. Older logs migrate from localStorage after a successful database write. The signed-in app syncs automatically when online. Tap a header warning or open **Settings → Account and sync** to check status, sync manually or export a recovery copy.

**Signing out leaves the device copy in browser storage.** Use a separate browser profile for each person. Keep a private JSON backup outside the browser before clearing site data or changing devices.

| Under **Settings → Data and backups** | What it does |
| --- | --- |
| **Download backup** | Saves the full log as a restorable JSON file. |
| **Automatic backups** | Keeps up to six distinct local checkpoints from workout saves and before destructive changes. Download a checkpoint to restore it. |
| **Restore from backup** | Validates a JSON file and previews its contents. Confirming replaces the device log, clears active timers and can replace the synced copy. |
| **Export workouts to Excel** | Creates a CSV with one row per logged set, including set type, weight, reps, time, notes, RIR and deload status. Use JSON for recovery. |

### If saving or syncing stops

- **Changes haven’t been saved** — Keep the page open and download a backup immediately. Free up space without clearing LockedIn's site data, then tap **Retry save**. Sync pauses until the local write succeeds.
- **Damaged sync record** — You can keep training with a valid device log while signed in. When online, LockedIn compares both copies and rebuilds the sync record if they match. If they differ, it asks you to choose. If the cloud copy is missing, uploads stay paused.
- **Sync conflict** — Use **Export local backup** and **Export cloud backup** before choosing **Keep this device** or **Use cloud version**. The chosen version replaces the other log in full.
- **Recover your training log** — Uploads pause if the saved log is unreadable or missing with sync information present. Choose **Check cloud**, inspect **Automatic backups** or restore a JSON file.

## Deployment

LockedIn is a static HTML, CSS and JavaScript app. Serve the client files listed in [sw.js](sw.js) over HTTPS. There is no frontend build step.

### Signed-in app

1. Set the Supabase project URL and `sb_publishable_` key in [cloud-config.js](cloud-config.js). Keep secret and service role keys out of browser code.
2. Provide an existing `public.gym_data` table with one row per user. [cloud.js](cloud.js) reads and writes `user_id` (user UUID), `data` (the complete JSONB log) and `updated_at` (timestamp with time zone). **The included migrations only set up notifications.** They do not create this table.
3. Enable row-level security. Limit authenticated reads, inserts and updates to `user_id = auth.uid()`. Check both existing and proposed rows on updates. Verify that anonymous users have no access and that no additional policies broaden access.
4. Enable email and password sign-in, disable public signup and anonymous sign-ins, and set the Auth Site URL to your deployment. The current invitation tool targets `https://lockedin-two-xi.vercel.app/`. **Forgot password?** requires email delivery and an allowed return URL.

To run the signed-in client locally, use Python 3 from the repository root and visit [http://127.0.0.1:8001](http://127.0.0.1:8001). This connects to the project in `cloud-config.js`. The example uses a separate port from the preview. If you already have a local log, keep using its original address and port to access that browser's saved data.

```sh
python -m http.server 8001 --bind 127.0.0.1
```

When a valid sync baseline exists, LockedIn checks `updated_at` before downloading the log. Writes upload the entire log and check the previous timestamp to detect concurrent changes. Update `updated_at` if you edit a row outside the app.

### Invite a friend

The owner can generate a private link without an email service. [tools/invite.cjs](tools/invite.cjs) uses fixed site and Auth URLs. If you host your own instance, update both destinations and the matching [invitation tests](tests/invite.test.cjs) first.

1. Deploy the password setup screen. Double-click **Invite friend.cmd** on Windows or run `node tools/invite.cjs` in a private interactive terminal with Node.js 22 or newer.
2. Check the recipient's email and confirm. Paste the project's `sb_secret_` key only into the hidden prompt. Clear it from the clipboard afterward.
3. Share only the generated link privately with the recipient. Anyone with the link can claim the account. Close the terminal afterward.
4. The recipient taps **Continue**, checks the email shown, sets a password in the same tab and signs in.

For an expired or interrupted invitation, check **Authentication → Users** in Supabase before retrying. The tool never resets an existing account's password.

### Optional push notifications

For a different deployment, update the project URLs in the migrations and the app URLs in the Edge Functions before deploying. Both functions use the verification settings in [supabase/config.toml](supabase/config.toml). The database checks the scheduler's private dispatch token before releasing jobs.

1. Deploy [rest-push](supabase/functions/rest-push/index.ts). Apply [the rest notification migration](supabase/migrations/202612250001_rest_push.sql) once. It sets up the scheduler and starts Web Push key generation.
2. Check readiness with `select keys is not null as ready from rest_private.config`. If initialization failed, fix the function, run `update rest_private.config set last_call=null where keys is null` and rerun the migration's final `cron.schedule` statement.
3. For workout reminders, deploy [workout-push](supabase/functions/workout-push/index.ts). Apply [workout reminders](supabase/migrations/20261229153754_workout_reminders.sql) and then [device protection](supabase/migrations/20261229153857_protect_workout_devices.sql). Run [the SQL checks](supabase/tests/workout_reminders.sql) to verify dates, time zones and permissions with synthetic data.
4. Reopen the installed app and allow notifications. Start a rest timer, switch apps and return before expiry to check the in-app alert. Repeat with the screen locked through expiry and check for one notification.

The rest scheduler checks every two seconds while active and stops when idle. Rest notifications contain no workout details. The workout reminder job checks every 15 minutes and can claim each device once per local date during the 18:00–18:29 window.

## Development

Use Node.js 24 to match [GitHub Actions](.github/workflows/checks.yml). Install Chrome for the Playwright suites, or set `CHANNEL=msedge` to use Edge. From the repository root, run the same checks as CI.

```sh
npm ci --ignore-scripts
npm run lint
npm test
npm run test:mobile
npm run test:offline
```

- **Unit tests** cover training calculations, backup validation, log upgrades, invitations and notifications.
- **Mobile tests** exercise workout flows, reports, multiple browser contexts, storage migration, failed writes, recovery and sync with 1,000 synthetic workouts.
- **Offline tests** use a temporary loopback server and a real service worker to reopen a workout offline and reconnect. Both browser suites mock Supabase.

`npm run format` rewrites source files with Prettier. When shipping client changes, update the file list and bump the cache version in [sw.js](sw.js).
