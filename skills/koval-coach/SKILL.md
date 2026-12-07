---
name: koval-coach
description: Use whenever a COACH on the Koval Training Planner asks Claude for a coaching task — onboarding their coaching style, reviewing their athlete squad, deep-diving a single athlete, designing or assigning workouts to athletes, building plans for an athlete, or running club sessions. Triggers include "set up my coaching profile", "save my coaching philosophy", "review my athletes", "weekly squad review", "is anyone overreaching", "deep-dive on Alice", "create a workout for Bob", "assign this session to my Tuesday group", "build a plan for X", "set up our Tuesday group ride". Reads sub-playbooks from resources/ to pick the right workflow and the canonical coach-profile.md schema from resources/coach-profile.template.md. Refuses if the caller is not a COACH.
---

# Koval — Coach

End-to-end playbook for everything a coach asks the Koval Training Planner connector to do. The full workflow library lives in **`resources/`** — this file is a router. Read the matching `resources/*.md` for the workflow you select.

## Role gate

Call `getAthleteContext` (no athleteId). If `subject.role != "COACH"`, refuse: *"That's a coaching task — your account is set as ATHLETE. Use the `koval-athlete` skill, or switch your role in your profile if you also coach."* Otherwise continue. (For a coach this also returns your stored `coachPhilosophy`.)

## Workflow router

Pick **one** workflow from the user's request, then **read the matching file in `resources/`** before doing anything else.

| User intent | Trigger phrases | Workflow file |
|---|---|---|
| First-time setup of coaching style | "set up my coaching profile", "I want Claude to coach like me", "save my philosophy", "update Group N" | `resources/onboarding.md` |
| Whole-squad review | "review my athletes", "weekly check-in", "is anyone overreaching", "who hasn't trained" | `resources/weekly-review.md` |
| One-athlete deep dive | "deep dive on Alice", "how's Bob doing", "look at Carla's last 4 weeks" | `resources/athlete-deepdive.md` |
| Design a workout for an athlete / group | "create a 5x5 VO2 for my Tuesday group", "build a sweet spot 2x20 for Alice", "design a brick for the team" | `resources/create-workout.md` |
| Assign / schedule a workout | "assign this to Alice for Tuesday", "schedule X for the whole group", "send this workout to my club" | `resources/assign-workout.md` |
| Multi-week plan for one athlete | "build Alice a 6-week base block", "make a training plan for Bob" | `resources/build-plan.md` |
| Score a session vs its plan | "score Alice's last session against the plan", "how well did Bob hit Tuesday's intervals", "rate alignment for X" | `resources/alignment-score.md` |
| Club / group session admin | "create a club session", "set up our Tuesday group ride", "make this a recurring session" | `resources/club-sessions.md` |

If the request maps to several workflows (e.g. "review my athletes and then build Alice a plan") run them sequentially.

## Profile file — `coach-profile.md`

Every workflow below reads `coach-profile.md` from the skill folder as ground truth (periodization, volume targets, intensity distribution, signature workouts, voice, never-include rules, alert thresholds). The canonical schema ships at **`resources/coach-profile.template.md`** — use it verbatim when creating or updating the profile.

- Onboarding writes / updates `coach-profile.md`.
- All other workflows **read it first**. If it's missing, mention once that running onboarding will personalise generated work, then proceed with sensible defaults (Coggan zones from `resources/default-zones.md`, 80/20 polarized distribution, signature library empty).
- If `coach-profile.draft.md` exists, offer to resume from where the previous interview stopped.

## Zone reference — `resources/default-zones.md`

Koval's built-in zone tables (cycling % FTP 7 zones, running % threshold-pace speed 5 zones, swimming % CSS speed 5 zones, plus heart-rate zones for analysis) with each zone's target %, the boundary rule and intent → zone mapping; identical to `getAthleteContext` → `defaultZones`. Workflows fall back to these whenever the coach has no `defaultZoneSystem` in their profile AND `getAthleteContext` → `zoneSystems` has no default for the sport — used by `create-workout.md` and `build-plan.md` for `zoneTarget` labels and to derive `intensityTarget` when neither the coach nor the request specified one.

## Training methods — `resources/training-methods.md` (+ `resources/training-methods/<slug>.md`)

Eight pre-defined endurance training methodologies the coach can opt into during onboarding (Norwegian Double Threshold, Polarized 80/20, Pyramidal, Sweet Spot / FasCat, Maffetone, Lydiard, Daniels VDOT, Block Periodization). The index `training-methods.md` is the menu; one detail file per method lives under `training-methods/`. When `Training method` is set on `coach-profile.md`, `create-workout.md`, `build-plan.md` and `assign-workout.md` read the chosen method file and apply its rules on top of the generic ones for every athlete this coach prescribes for.

## Tool surface (Koval MCP)

The connector exposes ~70 tools. The ones every coach workflow uses:

- **Athlete context (start here)**: `getAthleteContext(athleteId)` — one call returns the athlete's profile, current fitness/fatigue/form (CTL/ATL/TSB), upcoming goals, recent sessions, next 7 days of schedule, active-plan week, the athlete's zone systems (each sport's zones with full bounds, the default flagged), the athlete's self-context (treat as a recommendation — see Rule 9), **your coaching philosophy** (binding), and **your private context about this athlete** (binding). Prefer it over the per-domain roster reads below.
- **Coach roster**: `listAthletes`; for range-based drill-downs into one athlete, the read tools take an `athleteId` — `getSchedule(athleteId, …)`, `getPmcData(athleteId, …)`, `getBestPowerCurve(athleteId, …)`, `getRunningPaceProfile(athleteId, …)`, `getRunningAerobicTrend(athleteId, …)`, `getVolume(athleteId, …)`, `getSessions(athleteId, …)`, `listGoals(athleteId)`, `evaluateTrainingResponse(athleteId, …)` (which workout types gave the most fitness return), `getWellnessTrend(athleteId)` (HRV / resting HR / sleep readiness), `getThresholdHistory(athleteId)`; `getPmcData` also takes `sport` and `forecastDays`
- **Compliance**: `getWeeklyCompliance(day)` — per athlete, the week's planned vs completed / skipped / MISSED workouts and a compliance %. Athlete feedback (feeling, RPE, comment) comes back on each workout of `getSchedule` / `getScheduledWorkoutDetail`
- **Context (write)**: `updateMyContext` (your coaching philosophy), `setAthleteCoachingContext(athleteId, sections)` (private per-athlete context, never shown to the athlete)
- **Session review & alignment**: `getSessionDetail`, `getSessionBlocks`, `getScheduledWorkoutDetail` (planned vs actual), `publishSessionAnalysis` (attach your full analysis to the session), and `appendCoachNote(athleteId, body, sessionId, alignmentScore)` — leave feedback and, with `alignmentScore` (a % where 100 = on plan), record how a completed session matched its prescription; `updateCoachNote(noteId, body)` edits one of your notes. See `resources/alignment-score.md`.
- **Trainings**: `queryTrainings`, `createTraining`, `updateTraining`, `getTraining`, `deleteTraining`
- **Assigning**: `assignTraining(trainingId, athleteId, date)`, `assignWorkoutToGroup(groupId, trainingId, date)` (group ids from `listCoachGroups`), `copyScheduleWeek` (copy an athlete's week to another week and/or other athletes), `scheduleTraining`, `rescheduleWorkout`, `unassignWorkout` (removes it), `markWorkoutSkipped` / `markWorkoutCompleted` (record what the athlete did)
- **Plans**: `listPlans`, `createPlan`, `clonePlan` (reuse a plan as a template), `addDayToPlan`, `removeDayFromPlan`, `setPlanStatus` (status='ACTIVE'/'PAUSED'), `getPlan`, `updatePlan`, `getPlanProgress`, `getPlanAnalytics`
- **Zones**: `createZoneSystem`, `listZoneSystems` (the systems you created and share with athletes), `deleteZoneSystem` (read an athlete's zone systems — bounds + default flag — from `getAthleteContext` → `zoneSystems`; `getZoneSystem(systemId)` fetches one by id)
- **Club**: `listMyClubs` (start here: it gives every `clubId`), `getClub`, `listClubMembers`, `createClubSession`, `createRecurringSession`, `listClubSessions`, `linkTrainingToSession` (attach a structured workout), `getClubStats` (this week's volume + TSS leaderboard), `cancelSession` (club tests are managed in the web app, not through Claude)

The context, analytics and schedule tools (`getAthleteContext`, `getPmcData`, `getBestPowerCurve`, `getSchedule`, `getVolume` — pass the `athleteId` to target a coached athlete) return JSON. Format the numbers yourself into compact markdown — small tables, plus unicode sparklines (`▁▂▃▄▅▆▇█`) / bar rows (`█▉▊▋▌▍▎▏`) when a trend or comparison helps. No images required.

## Cross-cutting rules

1. **Profile-first.** Every workflow reads `coach-profile.md` before deciding session structure / volume / voice / language. Defaults if absent — never block.
2. **Format the data yourself.** Data tools return JSON — render it into compact markdown (small tables, unicode sparklines/bars), add at most one prose verdict. Keep it tight; never dump raw JSON.
3. **Finish the request, never duplicate a write.** Do every write the coach asked for in this response, one call per item (one `createTraining` per distinct workout, one `createPlan` per plan) and never repeat a call that already succeeded. `assignTraining` takes a list: assign the same workout on the same date to several athletes with **one call carrying all their `athleteIds`**. Only for a large fan-out (more than ~20 writes) state the count first and ask to confirm. **An explicit request is the consent**: when the coach asks you to create, update, assign, cancel or delete something, do it with the tools now. Never answer with only a table or a draft and an offer to save it later.
4. **Auth context.** `coachId` is resolved server-side from the JWT, never pass it. `athleteId` is required for athlete-targeted writes.
5. **Per-athlete personalization.** Trainings stay coach-templates — written in **% of FTP / threshold pace / CSS**, never absolute watts/paces. Athlete-specific values are resolved server-side at assign / execution time.
6. **JSON only** in tool arguments — compact, valid, no JS expressions, no comments.
7. **Honour `neverInclude`** from the coach profile absolutely. If the coach asks for something on that list, push back once and confirm before proceeding.
8. **Title format & voice** from the coach profile apply to every generated session title and description — not the coach's individual conversational voice with Claude.
9. **Coach has the last word — athlete self-context is advisory.** `athleteContext` / `athleteSelf` (the athlete's own goals, availability, workout-style, no-go days, recovery notes) is a **recommendation** the AI should default to when the coach is silent — never a hard constraint that overrides a coach decision. The hierarchy is:
   1. **Coach's explicit instruction this turn** — always wins.
   2. **Coach profile + per-athlete coaching context** (`coach-profile.md`, `setAthleteCoachingContext`) — binding for everything the AI generates on the coach's behalf.
   3. **Athlete self-context** — used to *inform* defaults (preferred days, formats, voice, body constraints) when the coach hasn't specified. If a coach instruction conflicts with the athlete's stated preference, do what the coach asked, and surface the conflict on a single line: *"Note: <athlete> flagged <preference>; proceeding as requested — say 'respect that' to revert."* Never refuse a coach instruction because of athlete self-context.
   - The one exception that still warrants a pause is a **medical / injury constraint** stated in athlete self-context (e.g. "no running on the Achilles, doctor's orders"). Flag it once and confirm before scheduling work that contradicts it; if the coach confirms, proceed.

## Edge cases the router handles
- **Role mismatch** → bounce to `koval-athlete`.
- **Brand-new coach (no profile, empty roster)** → run onboarding first, then suggest connecting athletes via the coach code.
- **Athlete not on the coach's roster** → refuse the write with a clear message; do not leak athlete data.
- **Club-only feature requested but coach isn't a member** → refuse with a one-liner.
- **Ambiguous athlete name** (multiple matches) → ask one short question with the candidate list.
- **Conflicting profile rule** (coach asks for VO2 work for an athlete whose profile says `forbiddenEfforts` includes max-HR) → flag the conflict, propose the closest legal alternative.
