# Connected apps: how synchronisation works

How Koval exchanges data with Strava, Garmin, Polar, Suunto, COROS, Wahoo, Nolio and Zwift. Each app
does up to two independent jobs:

- **Inbound — activities**: rides/runs/swims done on a device or app become `CompletedSession`s
  in the athlete's history.
- **Outbound — planned workouts**: workouts on the athlete's Koval calendar are sent to the app
  so they show up on the watch / in the other calendar on the right day.

Nolio is the only app that also sends **planned workouts inbound** (a coach planning in Nolio).

## At a glance

| App | Activities in | How | Planned workouts out | Planned workouts in |
|---|---|---|---|---|
| Strava | yes | webhook + manual import (up to 90 days); home-trainer rides uploaded out | — (no API) | — |
| Garmin | yes | push only (`activities`, `activityFiles` feeds) + backfill request (30 days) | auto-push switch → Garmin Connect calendar | — |
| Polar | yes | webhook + manual import | — (AccessLink cannot create workouts) | — |
| Suunto | yes | webhook + manual import (30 days) | auto-push switch → SuuntoPlus guides | — |
| COROS | yes | webhook + manual import (30 days) | — (push format not published) | — |
| Wahoo | yes | `workout_summary` webhook + manual import (30 days); only workouts recorded by Wahoo devices/apps | auto-push switch → plan + scheduled workout (rides and runs; shown on ELEMNT / Wahoo app 0-6 days ahead) | — |
| Nolio | yes | webhook `real.training.*` | auto-sync switch → Nolio calendar | webhook `planned.training.*` |
| Zwift | — | `.zwo` file download (no public API) | manual file | — |

Every inbound import is idempotent: sessions carry the provider's activity id
(`stravaActivityId`, `nolioActivityId`, …), so a webhook retry or a second manual import never
creates a duplicate.

### Where connections are stored

Each connected app is one entry of `users.connectedAccounts` (`STRAVA`, `GARMIN`, `POLAR`,
`SUUNTO`, `COROS`, `WAHOO`, `ZWIFT`, `NOLIO`): `externalId` (the provider's id for the athlete, which
webhooks are matched on; unique sparse index), `accessToken` / `refreshToken` (encrypted by
`TokenCipher` when `TOKEN_ENCRYPTION_KEY` is set), `expiresAt` (epoch s), `scopes`,
`connectedAt`, `lastSyncAt`, `oldestImportedAt` (Strava), `autoSync` (the auto-push switch),
`apiVersion` (Nolio) and `tokenSecret` (Garmin OAuth 1.0a leftovers). Disconnecting removes the
entry: `DELETE /api/integration/{provider}` for every app (revoking at the provider first where
it has an API: Garmin, COROS, Wahoo, Nolio). The former flat fields (`stravaId`, `garminAccessToken`…)
are moved by the `ConnectedAccountsMigration` startup task and still read until then.

### One activity, several apps (`integration/activity/`)

A watch that syncs to Garmin, Strava and Nolio produces the same ride three times. Every import
(webhook or manual, all providers) goes through `ActivityImporter` /
`CrossProviderDeduplicationService`: an activity is merged into an existing session of the same
athlete when

- the existing session came from **another** app (it carries some provider id, but not this one's),
- the start times are within **±2 min**,
- the sports match (when both are known), and
- the durations are within **max(2 min, 10 %)**.

The merge adds the new provider id to the session and only fills fields that were empty (power,
HR, cadence, speed, distance, moving time, title); it never publishes a second "session completed"
event. Sessions recorded in Koval or entered by hand (no provider id) are never merge targets. A
history import counts merged activities as `skippedDuplicates`.

### Webhook delivery (`integration/webhook/`)

All provider webhooks (Strava, Garmin, Polar, Suunto, COROS, Wahoo, Nolio) share one pipeline:

1. The controller checks the signature/token and the **per-IP rate limit** (`WebhookRateLimiter`,
   429 above `integration.webhook.rate-limit-per-minute`, default 600 per provider; the client IP
   is the last `X-Forwarded-For` hop, the one Cloud Run adds).
2. The event is stored in `inbound_webhook_events` (`InboundWebhookStore`) before the 200. A unique
   `dedupeKey` per provider (event id, or a hash of the payload) makes provider retries no-ops.
3. `InboundWebhookProcessor` handles it asynchronously through the provider's
   `InboundWebhookHandler`. Each attempt claims the event atomically (status `PROCESSING` with a
   lease), so two instances never run it twice.
4. On failure the event becomes `FAILED` and is retried with exponential back-off (1 min, 2 min,
   4 min … capped at 6 h) by `InboundWebhookRetryJob` (every 2 min, once across instances). After
   `max-attempts` (8) it is `DEAD`; an event whose lease expired (instance killed mid-processing) is
   picked up again.
5. A TTL index removes `DONE` events after 7 days and `DEAD` ones after 30 days.

Settings (`integration.webhook.*`, all optional): `max-attempts` (8), `retry-base` (PT1M),
`retry-max` (PT6H), `lease` (PT10M), `retry-interval` (PT2M), `done-retention` (P7D),
`dead-retention` (P30D), `rate-limit-per-minute` (600). To inspect a stuck import, look for
`status: "DEAD"` in `inbound_webhook_events`; `lastError` holds the cause.

### Strava events (`strava/StravaWebhookHandler`, `StravaActivityLifecycleService`)

The Strava webhook is not signed, so every non-create event is checked against the Strava API
before anything changes.

| Event | Effect |
|---|---|
| activity `create` | imported (or linked to the Koval ride it came from, see uploads below) |
| activity `update` | title refreshed from Strava; the sport too when the session is Strava-only. Not imported yet → imported |
| activity `delete` | ignored while Strava still returns the activity. A Strava-only session is deleted like a manual delete (FIT removed, the planned workout back to pending); a session merged with another app, or recorded in Koval and uploaded, only loses its Strava link |
| athlete `authorized=false` | ignored if the stored token still works; otherwise the Strava tokens are cleared (the athlete id stays, so reconnecting finds the account) |

## Outbound: home-trainer rides to Strava (`strava/StravaUploadService`)

When a home-trainer ride ends, the app saves the session, uploads its FIT file, then calls
`POST /api/integration/strava/sessions/{id}/upload` (only when Strava is linked). The backend sends
the FIT to Strava's upload API with `trainer=1` and `external_id = koval-<sessionId>.fit`, waits up
to ~12 s for Strava to process it and stores the activity id on the session (`stravaActivityId`).
The ride summary shows the outcome (sent, processing, reconnect needed, failed + retry).

- **Scope**: uploading needs `activity:write`, requested since December 2026. Athletes linked before
  get `RECONNECT_REQUIRED` until they reconnect Strava from Connected apps.
- **No echo**: Strava's webhook then announces the new activity. Before importing, the webhook and
  the manual import call `claimUploadedActivity`: an activity whose `external_id` names one of the
  athlete's sessions is linked to it instead of imported again (this also covers uploads still
  processing when the request returned). A Strava "duplicate of …" answer links the existing
  activity.
- Calling the endpoint twice never uploads twice (`ALREADY_ON_STRAVA`).

## Outbound: the calendar auto-push (`integration/sync/`)

One mechanism serves Garmin, Suunto, Wahoo and Nolio. Each is a `WorkoutSyncProvider` bean; adding an app
is one new `@Component`, nothing else changes.

### What is sent

Every **upcoming workout on the athlete's calendar**, whatever its origin:

- self-scheduled or coach-assigned (`ScheduleService`, `CoachService`),
- placed by a training plan (`PlanScheduleSyncService`),
- a club session the athlete joined that has a linked training (`SessionParticipationService`,
  `SessionTrainingLinkService`; the training matching the athlete's club group is used).

Library workouts that are not scheduled are **not** sent automatically; they can be sent by hand
(see below).

### By hand

- **A planned workout** (calendar card menu "Send to …", or the workout detail modal):
  `POST /api/schedule/{id}/sync/{provider}` (`ManualWorkoutSyncService`) pushes an upcoming
  pending workout of the caller's own calendar through the same executor, whatever the auto-push
  switch says. The copy then follows edits, reschedules and deletion like an automatic one.
- **A workout without planning it** (workout page "Send to …"): `POST /api/trainings/{id}/send/{provider}`
  (`integration/library/WorkoutLibraryService`) puts any training the caller can read in the app's
  own library: a Garmin Connect workout with no schedule, a Wahoo plan with no workout on a day
  (external id `koval-lib-<trainingId>`, rides and runs only), an undated SuuntoPlus guide
  (`koval-lib-<trainingId>`). Each app is a `WorkoutLibraryProvider` bean. The app's id is kept in
  `workout_library_exports` (athlete, training, provider), so sending again updates that copy
  (re-created when the athlete deleted it in the app). It is a one-shot copy: later edits of the
  training are not pushed, and nothing is retried. Nolio has no library: its "Push to Nolio" button
  sends the training dated on its creation day (`NolioPushService.push`, owner only).

### When

| Trigger | Effect |
|---|---|
| Workout scheduled / club session joined | created at the provider on its date |
| Workout rescheduled | provider copy moved |
| Training edited (`TrainingService.updateTraining`) | every upcoming pushed copy of it is refreshed |
| Workout deleted / unassigned / session left / plan removed | provider copy deleted |
| Auto-push switched **on** | the next 28 days of the calendar are pushed at once |

Everything runs asynchronously after the user's action has returned.

### Bookkeeping and robustness

Each (athlete, workout, provider) has a `WorkoutSyncRecord` (`workout_sync_records`) holding the
provider's id for the copy (`externalRef`), a status and the last error.

- **Create or update is decided from the record**, never from the event: if a copy exists it is
  updated, so a duplicate "created" event cannot create a second copy.
- **Wahoo** keeps `"<workoutId>:<planId>"` as `externalRef`: the structured workout is a plan
  (`plan.json` built by `wahoo/WahooPlanBuilder`: relative `ftp` / `threshold_speed` targets, sets
  as nested `repeat` intervals, ramps split into steps) uploaded under the external id
  `koval-<sourceId>` (reused if a record was lost), and a workout on the planned day at 08:00 in the
  athlete's time zone references it. Swims and bricks are skipped (Wahoo plans only exist for biking
  and running).
- **One call at a time per workout** (striped locks in `WorkoutSyncExecutor`): a create and an
  update fired milliseconds apart cannot both create.
- **Copy deleted by the athlete in the provider**: an update that gets "not found" re-creates it
  (Garmin, Nolio, Wahoo). Any other error is *not* turned into a create, so a timeout cannot leave two
  copies.
- **Retries**: a failure keeps the provider's error message and gets a `nextRetryAt`
  (5, 10, 20, 40, 80 min). `WorkoutSyncRetryJob` (every 5 min, one instance via `ScheduledJobLock`)
  runs due retries; failed deletions are retried too (`DELETE_FAILED`). A record stops retrying
  after 6 attempts, once its date has passed, when the athlete turned auto-push off or
  disconnected, or when the workout no longer exists (its copy is then removed).
- Providers throw on failure (they no longer swallow errors), so the real cause — expired grant,
  missing scope, sport not enabled in Nolio — is what ends up on the record.

## Nolio in detail

Nolio uses API v2 (`integration/nolio/`). Connecting stores the tokens and the `usr_…` id that
webhooks are matched on; users can connect through Koval's shared app or their own Nolio API app
(`nolio/app/`), each with its own webhook URL and signing secret.

### Inbound (webhooks, `nolio/webhook/`)

Webhooks are HMAC-verified, stored and processed through the shared webhook pipeline (see
"Webhook delivery"); Nolio's retries are deduplicated by event id. Events received through a user's
own app may only change that user's data.

| Event | Effect |
|---|---|
| `real.training.created/updated` | session created, or refreshed (merged into a matching session from another app) |
| `real.training.deleted` | Nolio-only session deleted; a Strava-backed session only loses its Nolio link |
| `planned.training.created/updated` | a workout planned in Nolio is imported as a training + scheduled workout on its date, and follows edits/moves |
| `planned.training.deleted` | the imported workout and its schedule entries are removed |
| `access.ended` | the connection is cleared locally |

### Outbound and echo handling

With **"Automatically send planned workouts to Nolio"** on, `NolioWorkoutSyncProvider` writes each
calendar workout as a Nolio planned training (`planned/trainings/`) on its scheduled date, with the
session title and the coach / session notes appended to the description.

Our own writes come back as `planned.training.*` webhooks. They are recognised by the `ptrn_` id
and skipped:

- calendar auto-sync: the id is looked up in `WorkoutSyncRecord.externalRef`;
- manual push: the id is in `Training.nolioRemoteId` / `nolioWorkoutId`.

`planned.training.created` is processed 20 s late (`nolio.webhook.planned-created-delay`), so the
record of a push still in flight is saved before its echo is looked up. The event is stored first,
so the delay survives a restart (the retry job picks it up).

Rules that keep the two calendars from ping-ponging:

- A workout **imported from Nolio is never pushed back** to Nolio (`NolioWorkoutSyncProvider.handles`).
  It is still pushed to Garmin/Suunto.
- For a workout **Koval pushed**, Koval is the source of truth: an edit made to it in Nolio is not
  copied back, and deleting it in Nolio only drops the link (the next change in Koval re-creates it).

### Behaviour change (December 2026)

Before, the Nolio switch pushed **every library workout** the athlete created or edited, dated on
its creation day, and nothing scheduled by a coach, a plan or a club reached Nolio. The switch now
sends the **calendar**, like Garmin and Suunto. Library workouts pushed earlier stay in Nolio and
keep their link; they are no longer updated automatically (use "Push to Nolio").

### Not covered

- No periodic pull from Nolio: the v2 list filters are not verified, so a missed webhook is not
  caught up. Nolio retries failed deliveries 5 times and disables the webhook after 20 consecutive
  failures; check the webhook status in Nolio if activities stop arriving.
- Club sessions linked to an edited training are not refreshed (only scheduled workouts are).
