# LockedIn

A personal training log built with plain HTML, CSS and JavaScript. It stores a local copy of workouts, routines, goals and body measurements and syncs them to the configured Supabase account when online.

## Run locally

The app expects a configured Supabase project, a sign-in account and the existing per-user `gym_data` table. The browser uses the project URL and publishable key in `cloud-config.js`. No database changes are needed for goals, routines, failure tags or measurements. They are stored in the same JSON record.

From this directory, run `python -m http.server 8000 --bind 127.0.0.1` and open `http://127.0.0.1:8000`. Keep using the same address and browser to access that browser's saved data. No package installation or build is needed for the app.

On iPhone, open the HTTPS deployment in Safari and use Share → Add to Home Screen. Launch it online and sign in first. Give the service worker time to cache the files, then close and reopen the app before testing airplane mode. By default, rest alerts use foreground audio and vibration. With the push backend configured, open **Settings → Notifications → Background notifications** and allow notifications. On iPhone, use the Home Screen app on iOS 16.4 or newer. Push requires a connection and delivery can be delayed or silenced by Focus. While LockedIn is visible, only the in-app alert plays. Leaving the app or locking the screen schedules a notification for the remaining rest time. Returning cancels it. A connection failure or a push already in transit can cause a missed or late alert.

## Workout reminders

After your first workout, you can turn on **Workout reminders** on the completion screen or in **Settings → Notifications**. This optional switch is independent of rest timer notifications. Each enabled device receives up to three reminders around 18:00 in its last reported time zone, 14, 30 and 60 calendar days after the latest completed workout in the synced log. A newer workout resets the schedule once it syncs. Tapping the reminder opens Workout.

Sign out or turn the switch off to stop reminders on that device. If a change is pending, reopen LockedIn online to finish syncing it. An alert already in transit may still arrive.

For a new deployment, configure rest notifications below first. Deploy the `workout-push` Edge Function with the verification setting in `supabase/config.toml`, then apply the `workout_reminders` and `protect_workout_devices` migrations in order. Update the project and app URLs for other environments. The `lockedin-workout-push` job checks eligibility every 15 minutes. A second check in the 18:00–18:29 window covers missed scheduler runs. The dispatcher claims each device once per local date. Run `supabase/tests/workout_reminders.sql` to verify dates, time zones and permissions with synthetic data.

## Rest notifications setup

1. Deploy `supabase/functions/rest-push/index.ts` to the same Supabase project as the app as `rest-push` with `verify_jwt = false` (see `supabase/config.toml`). Only the scheduled dispatcher has the private token required by the database function. Keep the service role key server-side.
2. Apply `supabase/migrations/202612250001_rest_push.sql` once. The endpoint in the migration is specific to this project. The job bootstraps the Web Push keys and stops when idle. Check `select keys is not null as ready from rest_private.config` after setup. If setup failed, fix the function and reset the bootstrap with `update rest_private.config set last_call=null where keys is null` and rerun the migration's final cron.schedule statement. Do not copy private keys into client code.
3. Deploy the web files over HTTPS. Close and reopen the Home Screen app to activate the updated service worker. Allow rest notifications, complete a set, then switch apps. Return before the timer ends and check that only the in-app alert plays. Repeat with the screen locked through expiry and check for one notification.

The signed-in browser sends a push subscription, random device identifier, revision and deadline separately from the training log. The scheduler checks every two seconds while active, clears the subscription when claimed or cancelled, and discards stale reminders. It sends a generic message without workout details. The local preview disables cloud calls and cannot deliver push.

## Invite-only access

Manage accounts in the Supabase dashboard. LockedIn uses the publishable key only. Never put an admin key in the app.

Before the first invitation, verify these settings in the production project.

- Keep public signup and anonymous sign-ins disabled. Leave email and password sign-in enabled.
- Set the Auth Site URL to `https://lockedin-two-xi.vercel.app/`. Manual links require no email service.
- Verify row-level security on `public.gym_data`. Authenticated users should only read, insert and update rows with `user_id = auth.uid()`. Check both existing and proposed rows on updates. Check for additional permissive policies and verify that anonymous users have no access.
- Deploy the password setup screen before sending links. The LAN preview deliberately omits cloud authentication.

### Invite a friend from the owner's computer

1. Double-click **Invite friend.cmd** on Windows or run `node tools/invite.cjs` in a private terminal with Node 22 or newer.
2. Enter the friend's email and check it before confirming. This creates a Supabase invitation for that account.
3. Paste your project's `sb_secret_` key from Supabase Settings → API Keys into the hidden prompt. Keep it private. Never put it in a command, source file, chat or the app. Clear it from your clipboard afterward.
4. Send only the printed link directly to the intended person over a trusted private channel. Anyone holding it can claim the account. Close the terminal afterward.
5. The recipient opens the link on their own device and taps **Continue** to redeem it. They should check the displayed email and finish setting their password in that tab. Then they return to LockedIn and sign in.

Use a separate browser profile for each person. Signing out leaves a cached copy of the training log on the device. For expired or interrupted invitations, check the account in Supabase Authentication → Users before retrying. The tool never resets an existing account's password.

## First-time setup

After you sign in for the first time, choose a weekly workout goal (3 by default) and optionally enter your bodyweight in kilograms. Tap **Continue** to go to Home. You can edit the goal there. Your weight is saved as today's first measurement in **Statistics → Body**.

If you leave bodyweight blank, you can still log reps and added weight. During your first workout with a bodyweight exercise, tap **Log bodyweight for volume estimates** to add it without leaving the workout.

Setup appears only for newly created training logs. Existing logs open normally, even with no saved routines. Setup completion syncs with your training log. On a new device, sign in online so LockedIn can check for your existing log first.

## Routines and exercises

New accounts start with 44 exercises in the library, no saved routines and no workout history. On **Workout**, tap **+ Create routine** to build your own plan or **+ Empty workout** to start training right away. Existing accounts keep their routines. To remove any routine, including the original Upper body or Lower body, tap its pencil, choose **Delete routine** and confirm. Saved workouts and active sessions stay intact.

Choose **Explore starter routines** on the empty Workout screen or in **Settings → Routines**. The plans are Full Body (2–3 days), Upper / Lower (4 days), Push / Pull / Legs (3 or 6 days) and Upper / Lower + PPL (5 days). Plans matching your training frequency appear first with a **Matches your weekly goal** badge. A three-day goal matches both Full Body and Push / Pull / Legs. The schedules are examples. They do not change your goal or assign training days.

Expand a routine to review sets, rep ranges and rest. **Swap** replaces an exercise in place. **Customize** opens the routine editor. Apply your edits, then check the routines you want and tap **Add**. Closing the plan before adding discards routine drafts. As in the regular editor, creating a new library exercise saves that exercise immediately. Unavailable exercises are listed and left out. Previously added routines and matching names start unchecked, including routines shared between plans. Selecting one creates a separate copy. Added routines can be edited or deleted like any other routine. Starting weights are not prescribed.

When you add two or more starter routines together and have no active rotation, LockedIn shows their order. Choose **Enable rotation** to highlight the first one on Workout. **Maybe later** keeps the routines without starting a rotation.

To set up your own order, open **Settings → Routines → Routine rotation**. Select at least two routines with exercises. Drag the handles or tap one to move a routine. Choose **Start rotation** to highlight the first checked routine on Workout. **Skip** moves to the next routine without logging a workout. Tap **Up next** to change the order or turn rotation off.

Finishing a routine in the rotation with at least one working set advances to the routine after the one you finished, even if you trained out of order. Days off, other workouts and changes to History leave your place alone. Removing a routine or its last exercise takes it out of the rotation. The rotation turns off if fewer than two routines remain. The order and current position sync with your log.

The home screen shows Monday through Sunday, weekly totals and shortcuts to preview or edit each routine. Tap the workout count beside **This week** to change your weekly workout target or expand **Set targets per muscle** to set optional weekly set counts. The same targets are available in **Statistics → Overview → Targets**.

The exercise library groups exercises by primary muscle and sorts each group alphabetically. The 44 built-in exercises include editable set counts, rep or time ranges, and weight steps where applicable. Push-ups and Hanging Leg Raises start with estimated shares of 70% and 30% of bodyweight for tracking. Pull-ups and Dips start at 100%. You can adjust these percentages in **Settings → Exercise library**. Plank uses a 30–60 second timer range.

Existing accounts and older backups keep their exercises, names, targets, routines and history. The upgrade adds up to 24 new exercises once. It skips IDs and matching names already in the log, including deleted exercises.

Name your routine, then select exercises in workout order. Search by name or filter by muscle. Tap a selected exercise again to deselect it. **Review routine** shows the total number of selected exercises.

If an exercise is missing, tap **+ Create exercise**. The name starts with your search text. Creating it saves it to the library and selects it at the end of the draft. Closing the exercise form without saving returns you to the picker with your selections intact.

Review shows exercise and set totals. Use **+ Add exercises** to revisit the full list with the current order selected. Drag the handles to reorder, tap a handle to move an exercise one place, or use the up and down arrow keys while the handle has focus. Existing routines open directly in review.

- Tap an exercise to change sets, set types, target range, rest and weight step for this routine only. A warm-up uses one set slot. Tap **Done** to close the fields or **Cancel** to discard those edits. To remove an existing customization, choose **⋯ → Use exercise defaults**.
- To pair Seated Cable Row with Pull-ups, put Seated Cable Row immediately after Pull-ups. On Seated Cable Row, choose **⋯ → Superset with Pull-ups**. The app alternates between the exercises and starts the rest timer after each round. Choosing **Remove superset** or changing the preceding exercise clears the pairing.
- Choose **Remove from routine** to take an exercise out of this routine. It stays in the library.

Tap **Save routine** to keep your changes, including any open customization fields. During a workout, **More** also lets you create or break a superset for that session.

In **Settings → Exercise library**, search by exercise name and use **All muscles** to filter by primary muscle. **Upper body** and **Lower body** use the primary muscle automatically. You can add any exercise to any routine, including the original Upper body and Lower body routines. The dropdown lists only primary muscles used by exercises in your library. For example, choose **Chest** and search for **press** to narrow the list to chest presses.

To create a weighted exercise, enter the **Exercise name** and choose a **Primary muscle**. The defaults are 3 sets of 8 to 12 reps. For pull-ups or push-ups, change **Exercise type** to **Bodyweight**. Selecting routines is optional.

Open **Advanced options** to add secondary muscles or equipment notes, adjust rest, or set a different **Weight step (kg)**. This is how much the weight buttons add or subtract and how much the app suggests increasing the weight. The default is 2.5 kg. Bodyweight exercises also let you adjust the percentage lifted.

Choose a timed exercise for holds or intervals. Enter whole seconds or start the stopwatch and tap **Stop & complete**. Timed exercises have longest-set and total-time records. They count toward working sets but contribute no kilograms.

Save details like seat height, pin position or handle choice in **Settings → Exercise library → select an exercise → Advanced options → Equipment notes**. During a workout, expand the exercise and tap **More → Equipment notes** to update the reminder for future sessions. To track different machines separately, create a regular exercise for each one and give them distinct names.

The sign-in screen can request recovery email through Supabase. Email delivery and an allowed return URL are needed for **Forgot password?**. Manual invitation links still work independently.

On the **Workout** tab, tap **Preview** to check exercise order, muscles, rest times and targets. Scroll the list while **Edit** and **Start workout** stay in reach. Use the pencil on a routine card to edit it directly.

## During a workout

After you finish, the headline shows training volume when it can be calculated. If bodyweight is missing, it highlights working reps and any timed work. Warm-ups are excluded from working totals. When bodyweight is missing, expand the partial volume explanation in Statistics. Exercise charts show **Why is data missing?** only when a missing measurement affects the selected metric and period.

**Save as routine** appears on the completion screen and in History summaries for custom sessions or when the saved exercises, order, sets, set types, supersets or plan settings differ from the original routine. Changes to logged weights, reps, times or notes alone keep the button hidden. Review the name, order, sets and supersets, then tap **Save routine**. This creates a separate routine. It keeps saved targets and otherwise uses the range of reps or seconds logged across working sets. Deleted exercises are skipped and each exercise can have up to 30 sets.

- **History** compares working sets across the last three sessions, with the newest highlighted. Totals show reps or seconds. Personal bests use all previous sessions. For bodyweight exercises, BW means no added weight. Use **Notes** for exercise notes. The **Undo** arrow beside the workout name turns lime when available and restores the latest workout edit in memory, including the previous timer. Saving, discarding, reloading or replacing the session ends that undo history.
- Tap **Details** beside the workout name to change the session name or date. Save to apply both changes, or tap outside to cancel.
- Tap a set number and choose its type, then tap **Apply**. Coach may suggest a change based on matching loads, your rep range and your configured weight step.
- Turn on **Settings → Keep screen awake** to keep the display on during a workout if your browser supports it.
- Start a routine or an empty session. Tap an exercise to expand it. Completing its final set opens the next unfinished exercise. When no sets remain in the workout, the rest timer clears automatically.
- Tap − or + to adjust reps by one or weight by the exercise's configured weight step. Tap either number to type it directly. Weights accept a comma or a dot. For pull-ups, enter only added weight and use zero for unweighted sets.
- Completing a normal or failure set on a weighted exercise fills blank weights in later normal and failure sets. Existing weights stay unchanged, including zero. Undo reverses the completion and the fill together.
- Use **+ Set** to append a normal set. Tap a set number or tag to choose Normal, Warm-up (W), Failure (F) or Drop set (D) or remove the set. Undo is available briefly after removal. Choose **Insert warm-up before working sets** in the same menu to keep all planned sets.
- Failure sets automatically record 0 RIR. Failure and drop sets count as working sets. For a drop set, enter the reduced weight you used.
- **Notes** shows the last note and today's editor. **Swap** replaces an exercise for this session only. Same-muscle suggestions appear first, followed by the remaining exercises grouped by muscle. Search the whole list by name or muscle. Exercises already in the session are excluded. Drag the handle beside an exercise to reorder this workout, or tap the handle and choose **Move up** or **Move down**. The saved routine stays unchanged. Use **More** to remove an exercise.
- Finish to save completed sets and see a summary. Personal records are grouped by exercise. Tap an exercise to compare each previous best with the new one. If only one exercise earned records, its details open automatically.
- Reopen summaries in History. Edit a workout to correct the date or duration. History opens in **Month** with the three latest workouts for the selected month. Tap **View December workouts** (the month changes with the calendar) for the full list grouped by week and its workout count. Swipe the calendar left for the next month or right for the previous one, or tap the month and confirm with Apply. Tap a highlighted day to open its workouts. Use **Log a past workout** to add a session and select its date. Past entries skip automatic timers. Enter the duration in minutes when logging a past workout or leave it at zero.
- In **History**, switch to **Year** and choose an activity year. The activity calendar shows a yearly heatmap, total workouts, average workouts per week and the busiest month or months with workout counts. The average runs from the first workout of the selected year through today or December 31 for past years. The first seven days count as one week.

## Reports and insights

**Settings → Training → LockedIn Coach** turns workout targets, next-session suggestions and plateau alerts on or off together. Coach starts on. Your choice syncs with your training log. Records, goals and exercise comparisons stay visible either way.

**Statistics → Exercise** starts with the last exercise with working sets in your most recent completed workout. When you select a specific exercise, LockedIn remembers your choice on this device for your account.

- Open **Statistics → Overview → Targets** to set a weekly frequency and optional muscle targets. The default frequency is three workouts. Choose up to three secondary muscles per exercise in Settings. Enable **Include secondary muscle estimates** in **Sets by muscle** to count each working set as one set for the primary muscle and half a set for each secondary muscle. This applies to past workouts too, regardless of earlier percentages. Month-to-date volume is scaled to seven days.
- LockedIn Coach computes optional targets locally. It never edits your sets. A check appears when you complete the suggested set at the target weight and reps, or meet a total-rep goal at matching weights. Correcting a completed set updates the check. The summary counts targets reached across the workout, including lifts where both weight and reps changed. It also highlights personal records, improved and maintained exercises, then shows up to three suggestions for next time.
- Coach compares regular working sets, including failure sets. Warm-ups and drop sets do not influence its targets. After a dip of at least two reps below the rounded average of the previous two or three matching sessions, it can suggest returning to that average. For a plateau it can suggest one more rep than your recent best. Open **What can I try?** under **Possible plateaus** for more options.
- Average workout duration excludes zero-minute sessions.
- In the **Previous** column, F marks a previous working set tagged Failure. Older RIR values remain in backups and exports and do not influence suggestions.
- **Exercise** includes a relative strength metric (estimated total 1RM divided by dated bodyweight) and interactive charts. Tap or drag across an Exercise or Body chart to inspect entries. Use the arrow keys to step through points. On Exercise charts, tap **Open workout** or press Enter to view the selected session. Weight and reps goal lines show each threshold separately.
- Choose **Week**, **Month** or **Year** at the top of Overview. Use the arrows to browse, tap the date to jump to a period, or tap **Today** to return to the current period. For a week, choose any date within it. The weekly goal streak and personal best are measured through the selected period or today. Reach your workout target each Monday through Sunday to extend the streak. Only sessions with at least one completed working set count toward the goal and the Overview workout count. Warm-up-only sessions stay in History and still contribute to logged time. A missed week resets it on Monday. Changes to your target affect the current week and future weeks. Older workouts use the target in place before your first recorded change.
- Replacing or removing a goal archives it. Current goals are evaluated against saved sessions. Archived goals retain their result when archived.

## Reading progress

**Statistics → Overview** defaults to this week (Monday through Sunday) and shows workout totals, weekly streak, all-time personal bests, goals, possible plateaus and sets by primary muscle. Expand an exercise to see each best and the date you first achieved it. NEW highlights bests improved this week. The weekly counter counts each improvement, even if you broke the same record twice. **Exercise** includes charts and session records. **Body** tracks bodyweight in kilograms and arm, chest, waist and thigh measurements in centimetres.

- Completed warm-ups appear in History and exports. Only working sets count toward progression, volume, goals and records. Older sets without a warm-up flag count as working sets.
- Equal loads and set counts are compared using total reps. With equal reps, a consistent change in load is compared directly. Mixed changes are marked “Changed”. Session volume is compared with the last workout from the same routine with matching exercises and working-set counts.
- Each exercise's first session establishes a baseline. Later sessions can set separate records for max weight, max reps in a set, training volume and estimated 1RM. Max weight and reps can come from different sets. Estimated 1RM uses Epley except for single reps.
- Volume multiplies reps by the logged weight for external lifts such as barbell squats. Bodyweight exercises add the configured share of bodyweight to the logged weight before multiplying. Without a dated measurement, totals include only added kg for those exercises and are marked incomplete. Incomplete values are excluded from volume trends, comparisons and records.
- For bodyweight exercises, log your weight under **Statistics → Body**. Each session uses the latest measurement on or before its date. The estimate uses the selected percentage of bodyweight (default 100%) plus added kg, then subtracts the bodyweight portion to show extra kg. Changing the percentage recalculates all sessions. The first session with a measurement establishes the 1RM baseline.
- Added-weight suggestions work without measurements. Complete the planned regular sets at the top of your rep range to see a suggested increase on the first set. Once all sets reach the top again, Coach can advance the next set. It follows mixed weights only when your history shows the preceding steps at your configured increment. If every set was tagged Failure, Coach offers repeating the weights as an alternative.
- A training goal requires both weight and reps in a single working set. Overview and Exercise show the most reps at or above the target weight and the heaviest weight for at least the target reps, using all saved working sets. If neither target has been met, the heaviest set is shown.
- A possible plateau means the last four sessions used the same sequence of weights and none of the last three beat the first session's total reps.
- In Settings, create routines, reorder exercises and search the exercise library by name or muscle. Deleting a library exercise removes it from routines but keeps its saved history and any active session.

## Data and backups

LockedIn keeps the training log, its last synced version and the recovery copy in IndexedDB on this device. The first launch after upgrading copies the old records from localStorage in one transaction. The old records are removed only after the transaction succeeds. The existing Supabase account and training log stay in use. No database migration is needed.

When a valid synced copy exists, LockedIn checks the cloud row’s `updated_at` timestamp before downloading the log. Unchanged checks and successful uploads only need the timestamp in the response. Edits still upload the complete log to the same row. If you edit a row outside the app, update `updated_at` too so other devices can detect the change.

If **Changes haven’t been saved** appears, keep the page open and download a backup. Free up space on the device without clearing LockedIn’s site data, then choose **Retry save**. Sync pauses until the changes are saved locally. If a clock adjustment caused an older workout to have a negative duration, LockedIn resets that duration to zero when loading an otherwise valid log. You can correct the duration in History.

Sync runs automatically when signed in and online. The header only shows offline, failure and conflict warnings. Tap a warning or open **Settings → Account and sync** for manual sync, sign-out and recovery export. If the device and cloud have both changed, export both versions before choosing one. Conflict resolution replaces a full version. Sign-out leaves the device copy in browser storage.

Export a private JSON backup regularly. Restoring replaces the local dataset, clears the rest timer and can sync to the cloud. CSV exports workout sets, including set type and RIR. The sound and vibration preference is local to the device.

Missing or unreadable local data with existing sync information opens a recovery screen and pauses uploads. Replacing a populated cloud history with an empty log requires confirmation. **Settings → Data and backups → Automatic backups** lists up to six distinct local checkpoints made on workout saves and before destructive changes. Download a checkpoint and select it in **Restore from backup**. **Download backup** saves a full JSON backup. **Export workouts to Excel** provides a CSV spreadsheet for analysis. Local checkpoints use IndexedDB on this browser and can be lost if site data is cleared. Keep private exports elsewhere.

## Development checks

The app remains a static site. For development, use Node 24, run `npm ci`, and have Chrome installed. Set `CHANNEL=msedge` to test with Edge instead.

- `npm run lint` checks the JavaScript. `npm run format` formats source files with Prettier.
- `npm test` runs calculation, validation, invitation and service worker tests.
- `npm run test:mobile` exercises the mobile UI, recovery, multiple browser contexts, storage migration, failed writes and sync with 1,000 synthetic workouts using a mock Supabase backend.
- `npm run test:offline` uses a temporary loopback server and real service worker to reopen a workout offline and reconnect to a mock backend.
- GitHub Actions runs the checks on pushes and pull requests.

The app shell cache list is in `sw.js`. Include new client files there and change the cache version when shipping an update.
