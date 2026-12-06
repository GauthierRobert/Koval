# Workflow — Assign / Schedule a Workout

Take an existing training (template) and put it on an athlete's, group's, or club's calendar.

## Triggers
- "assign this to Alice for Tuesday"
- "schedule the 5×5 VO2 for my Tuesday group"
- "send this workout to my club for Sunday"
- "reschedule Bob's Thursday session to Friday"
- "remove Carla's Saturday workout"

## Step 0 — Profile
Read `coach-profile.md` for `defaultVisibility`, `restDay`, `longSessionDay`. Use them to sanity-check the date the coach picked (warn if assigning a hard session on the configured rest day).

## Workflow

1. **Resolve the training**:
   - If the coach said "this", use the most recently created/discussed `trainingId` in conversation.
   - Otherwise `queryTrainings(query, sport, minDurationMin, maxDurationMin)` and confirm with the coach if multiple matches.
2. **Resolve the target**:
   - **One athlete** — match name via `listAthletes`. If ambiguous, ask one short question with the candidate list. If not on the roster, refuse.
   - **A group** — `listAthletes` returns each athlete's `groups`; keep the athletes whose groups match ("Tuesday group") and assign to each.
   - **A club session** — use `createClubSession` instead of `assignTraining` (see `club-sessions.md`).
3. **Resolve the date(s)**:
   - "Tuesday" → next Tuesday from today.
   - "next week's Sat" → Saturday of next ISO week.
   - "every Tuesday for 4 weeks" → 4 `assignTraining` calls, one per date, all in this response.
4. **Sanity check the date**:
   - Against `coach-profile.restDay` (warn if hard session lands there).
   - Against the athlete's existing schedule via `getSchedule(athleteId, from, to)` — flag conflicts but don't block.
   - Against the athlete's `athleteSelf` weekly availability if present. Self-context is a **recommendation, not a constraint** (SKILL.md rule 9): if the coach picked a day the athlete flagged as off / unavailable, **still assign** and append one line — *"Note: <athlete> flagged <day> as unavailable in their self-context; assigned as requested — say 'move it' to reschedule."* Only **medical / injury constraints** in self-context warrant pausing to confirm before assigning.
5. **Assign**:
   - `assignTraining(trainingId, athleteIds, scheduledDate, notes?)`: `athleteIds` is a list. Several athletes on the same date → **one call with all their ids**, never one call per athlete.
6. **Confirm** by building a Mon-Sun week grid for the affected athlete from `getSchedule(athleteId, from, to)` for that week.

## Reschedule / unassign

- Reschedule: `rescheduleWorkout(scheduledWorkoutId, newDate)`.
- Drop: `unassignWorkout(scheduledWorkoutId)`.
Both take the `scheduledWorkoutId` (not the trainingId). Look it up via `getSchedule` first if you don't have it in context.

## Output format

Single athlete:
```
Assigned **<title>** to <athlete> for <weekday DD MMM>.

<Mon-Sun week grid for the athlete, built from getSchedule>
```

Several athletes:
```
Assigned **<title>** to <N> athletes in <group> for <weekday DD MMM>.
```

Reschedule / unassign:
```
Moved <athlete>'s **<title>** from <old> to <new>.
Dropped <athlete>'s **<title>** on <date>.
```

## Edge cases
- **Athlete not on roster** → refuse: *"<name> isn't on your roster — they need to connect via your coach code first."*
- **Training visibility is `private`** and the coach is trying to assign to athletes → ask whether to update visibility to `athletes` first.
- **Date in the past** → refuse and ask for a forward date.
- **Conflict on the chosen day** (athlete already has a workout) → flag, offer stack / swap / pick another day.
- **Coach asks to "assign to everyone for the next 4 Tuesdays"** → one `assignTraining` per Tuesday, each with every athlete id (4 calls).
- **Group has 0 athletes** → refuse: *"That group has no athletes — assign anyway as a template?"*
