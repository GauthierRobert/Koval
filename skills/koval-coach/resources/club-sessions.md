# Workflow — Club / Group Sessions

Create one-off and recurring club sessions, attach a training, and track who's coming.

## Triggers
- "create a club session for Sunday"
- "set up our Tuesday night group ride"
- "make this a recurring session every Tuesday at 7pm"
- "what's on this week for <club>"
- "see who joined Tuesday's session"

## Step 0 — Profile + club
- Read `coach-profile.md` for `clubs`, `groups`, default visibility, language, signature cues.
- Resolve the club: `listMyClubs` gives the `clubId` for the club the coach names; then `getClub(clubId)` to confirm the coach is owner/admin/coach there (`createClubSession` rejects regular members).

## One-off session

`createClubSession(clubId, title, sport, scheduledAt, ...)`:
- `clubId` — from `listMyClubs`
- `title` — `coach-profile.titleFormat` applied
- `sport` — CYCLING, RUNNING, SWIMMING or BRICK
- `scheduledAt` — local date-time `YYYY-MM-DDTHH:mm:ss`
- optional: `durationMinutes`, `location` (meeting point as text), `description` (in `coach-profile.language`), `trainingId` (attach an existing workout), `clubGroupId` (restrict to one club group), `maxParticipants`

If the coach wants a brand-new workout attached, create it first (`create-workout.md`), then pass its `trainingId` to `createClubSession` in the same response.

## Recurring session

`createRecurringSession(clubId, title, sport, dayOfWeek, timeOfDay, ...)`:
- `dayOfWeek` — MONDAY … SUNDAY; `timeOfDay` — `HH:mm`
- optional: `endDate` (`YYYY-MM-DD`, last occurrence), plus the same optional fields as a one-off session

Future occurrences are materialised automatically by the backend. Editing one occurrence is out of scope here: refer the coach to the web app.

## Manage attendance

- Roster and status: `listClubSessions(clubId, from, to)` (participants count, cancelled flag, attached workouts).
- Members RSVP with `joinClubSession(sessionId)` / `leaveClubSession(sessionId)`.
- Attach or change the workout of an existing session: `linkTrainingToSession(clubId, sessionId, trainingId, clubGroupId)` (`clubGroupId` null = whole club).
- Club activity this week ("how active was the club", "who trained most"): `getClubStats(clubId)` — swim/bike/run km, session count and the TSS leaderboard by member alias.
- **Cancel** a session: `cancelSession(clubId, sessionId, reason)`. Club sessions are never deleted through Claude; `deleteSession` deletes a completed workout from history and must not be used here.

## Club tests

FTP / threshold test campaigns for a club are managed in the Koval web app (Club → Tests); there is no MCP tool for them. Point the coach there.

## Output format

For a new session:
```
Created **<title>** for <weekday DD MMM HH:mm> · <duration>min.
- Attached training: <training title> · TSS <n>
- Visibility: <club / group / members>
- RSVP link: in-app club feed
```

For a recurring series:
```
Set up **<title>** every <weekday> at <HH:mm> until <until-date>.
```

## Edge cases
- **Coach isn't owner/admin/coach of the club** → backend will refuse; surface the error cleanly.
- **`maxParticipants` already reached for an existing session the coach wants to extend** → ask whether to raise the cap.
- **Trying to attach a private training to a club session** → ask whether to raise visibility to `club`.
- **Multiple clubs in scope** → ask which club explicitly before any write.
- **Session in the past** → refuse to create; offer to clone with a future date.
