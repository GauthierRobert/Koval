# Workflow — Single-Athlete Deep Dive

Full picture of one athlete: profile, form trend, power curve, last sessions, next scheduled sessions, with concrete next-step suggestions for the coach.

## Triggers
- "deep dive on Alice"
- "how's Bob doing"
- "look at Carla's last 4 weeks"
- "show me everything on <athlete>"

Also invoked automatically from `weekly-review.md` when the coach drills into a flagged athlete.

## Step 0 — Profile + resolve athlete
- Read `coach-profile.md` for thresholds and voice.
- Resolve the athlete: pass the name to `listAthletes` and match. If ambiguous, ask one short question with the candidates. If the athlete is not on the coach's roster, refuse: *"That athlete isn't on your roster."*

## Workflow

In parallel:
- `getAthleteContext(athleteId)` — name, sport focus, FTP/threshold/CSS, weight, role (`subject`), current CTL/ATL/TSB (`trainingLoad`), and the last ~14 days of sessions (`recentSessions`)
- `getPmcData(athleteId, from=today-90d, to=today)` — 90-day form trend
- `getBestPowerCurve(athleteId, from=today-90d, to=today)` — recent power curve (cycling)
- `getSchedule(athleteId, from=today, to=today+14d)` — what's already booked
- `getBestPowerCurve(athleteId, from=today-1095d, to=today)` — all-time PRs (cycling)
- Optional, when the coach asks what is working: `evaluateTrainingResponse(athleteId)` — which workout families (endurance, sweet spot, VO2max...) drove the 20-min power gain over the last 90 days
- Optional, for race context: `listGoals(athleteId)` — the athlete's goals with race dates and `daysUntil`

Format the fetched data yourself — all of it is athlete-scoped because you passed the `athleteId` to each read above:
- form trend → a CTL/ATL/TSB sparkline + latest-values table from `getPmcData`
- power curve (cycling only) → a bar row / table from the recent `getBestPowerCurve` (vs the all-time `getBestPowerCurve`)
- most-recent session → a compact card from the newest entry in `getAthleteContext(athleteId).recentSessions` (title, duration, avg power/HR, TSS, IF)

## Output format

```
## <Athlete name> — deep dive

**Sport:** <…>  ·  **FTP:** <…>  ·  **Weight:** <…>
**Current form:** CTL <…> · ATL <…> · TSB <…>  → <flag emoji + label>

### Form trend (90d)
<CTL/ATL/TSB sparkline + latest-values table from getPmcData>

### Last session
<compact card from the newest getAthleteContext recentSessions entry>

### Power curve (last 90d, cycling)
<table / bar rows from getBestPowerCurve vs getBestPowerCurve>

### Next 14 days on the calendar
| Date     | Workout           | Status   |
|----------|-------------------|----------|
| Tue 14   | VO2 5×4           | PENDING  |
| Thu 16   | Tempo 3×15        | PENDING  |
| Sun 19   | Long Z2 3h        | PENDING  |

### Coach actions to consider
- <bullet 1, derived from TSB / missed sessions / curve trend>
- <bullet 2>
- <bullet 3>
```

The action bullets should reference the coach's profile thresholds. Examples:
- TSB < `overreachTsb` → "Cut Thursday's tempo, replace with a recovery spin."
- No sessions in `missedSessionAlertN` days → "Reach out — eight days quiet."
- 30d power curve > 5% below all-time at the athlete's race duration → "Race-specific sharpening is overdue."

## Follow-ups
- *"Want me to build him a recovery week?"* → `build-plan.md`
- *"Want me to swap Thursday for an easy spin?"* → `assign-workout.md` (with `rescheduleWorkout` / `unassignWorkout` + new `assignTraining`)
- *"Want me to create a sharpening session for his race in 3 weeks?"* → `create-workout.md`

## Edge cases
- **Athlete has no recent sessions** → drop the "last session" and "power curve" sections, just show the profile + scheduled work.
- **Cycling tools called on a runner** → skip the power curve; summarise duration / TSS / pace from `getAthleteContext(athleteId).recentSessions` instead.
- **Athlete profile is private to athlete (free-form prefs)** → you cannot read `athlete-profile.md` — work from MCP data only.
- **Athlete self-context (`athleteSelf`) contradicts what you're about to suggest** — surface it as a *signal*, not a veto. e.g. "Bob wrote 'Sundays off' but is missing his long ride — coach decides whether to push or reschedule." Self-context is a recommendation (SKILL.md rule 9); only flag injury / medical entries as something to pause on.
- **Coach explicitly asks for a longer window** → adjust `from` to `today-180d` or whatever.
