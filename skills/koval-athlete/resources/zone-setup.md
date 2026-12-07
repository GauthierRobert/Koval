# Workflow — Zone Setup

Capture the athlete's threshold value and create a personalised zone system for the relevant sport.

## Triggers
- "set up my zones"
- "I just did an FTP / ramp test, my new FTP is …"
- "create my running pace zones"
- "set my CSS"
- "reset my zones"
- "set my heart-rate zones", "my LTHR is …", "my max HR is …"
- Triggered as a sub-step of onboarding when threshold is null

## Workflow

1. **Current state** — `getAthleteContext` → check `subject.ftp`, `subject.functionalThresholdPace`, `subject.criticalSwimSpeed`, `subject.lthr`, `subject.maxHr`.
2. **Determine sport and kind** from the request:
   - Power → CYCLING (FTP in watts)
   - Pace → RUNNING (threshold pace, sec/km)
   - Swim → SWIMMING (CSS, sec/100m)
   - Heart rate → LTHR (bike/run) or max HR (swim), in bpm. Heart-rate zones only analyse completed sessions; workouts are still prescribed in power/pace zones (see `default-zones.md` → Heart rate).
3. **Capture or confirm the threshold**:
   - If provided ("my FTP is 280"), use it.
   - Otherwise ask: *"What's your FTP / threshold pace / CSS? Or share a recent ramp/test result and I'll estimate."*
   - Ramp test peak power → FTP ≈ `0.75 × peakPower`.
   - 20-min test best power → FTP ≈ `0.95 × P20`.
   - Running threshold ≈ 5k race pace − 5 sec/km (rough), or 10k race pace.
4. **Persist** — one `updateProfile` call, passing only the field for the relevant sport (leave the others null):
   - Cycling: `updateProfile(ftp=<watts>)`
   - Running: `updateProfile(thresholdPaceSecPerKm=<sec>)` — e.g. 4:10/km = 250
   - Swimming: `updateProfile(swimCssSecPer100m=<sec>)` — e.g. 1:35/100m = 95
   - Heart rate: `updateProfile(lthr=<bpm>)` and/or `updateProfile(maxHr=<bpm>)`
5. **Existing default zone system?** — check `getAthleteContext` → `zoneSystems` for an entry with this `sportType`, `isDefault: true` and the **same kind** of reference (power/pace, or heart rate: `THRESHOLD_HR` / `MAX_HR`). A sport has one default of each kind; an HR default never replaces the power/pace one.
   - If one exists: *"You already have a default zone system. Replace or keep?"*
   - If none, proceed.
   - Only a threshold changed and the zones stay the same? Stop here: zones are % of the threshold, so they follow it.
6. **Create the zone system** — always call `createZoneSystem(name, sportType, referenceType, referenceName, referenceUnit, zones, defaultForSport=true)` when the user asked for zones; do not stop at showing a table. `defaultForSport=true` makes workouts use it (pass `false` only when the user wants to keep the current default). To switch the default to an existing system later, call `setDefaultZoneSystem(zoneSystemId)`.
   - Take the bounds, names and targets from `default-zones.md` (also in `getAthleteContext` → `defaultZones`): pass each row as `{label, low, high, description, target}`, with `high: 300` for a `151+` / `106+` row, unless the user asked for custom bounds.
   - List zones easiest first with increasing lower bounds.
   - Running and swimming bounds are **% of threshold speed: higher % = faster** (running Z1 0-75 … Z4 96-105, Z5 106+; five zones). A pace slower than threshold is below 100 %, never above. To place a pace in a zone, call `resolveZone` rather than computing it yourself.
   - Heart rate: `referenceType` `THRESHOLD_HR` (bike/run, % LTHR) or `MAX_HR` (swim, % max HR), `referenceUnit` `bpm`, bounds from the heart-rate tables in `default-zones.md`.

7. **Confirm** from the `createZoneSystem` return value (or re-read `getAthleteContext` → `zoneSystems`) and render a one-line summary.
8. **Suggest follow-up** — *"Want me to capture the rest of your training preferences now (available days, goals, voice)?"* → `onboarding.md`.

## Output format

```
Done. <Sport> zones set.

**Threshold:** <value> <unit>
**Zone system:** <name> — <N> zones

| Zone | Range | Label |
|------|-------|-------|
| Z1   | 0-55% | Active Recovery |
| Z2   | 56-75%| Endurance |
| ...

Future workouts will use these for targets and TSS (heart-rate zones: for session analysis).
```

## Edge cases
- **No threshold value and can't estimate** → suggest a 20-minute test (cycling) or 30-min time trial (running) and offer to schedule via `find-workout.md`.
- **Custom zone bounds requested** → pass the user's values straight to `createZoneSystem` (easiest zone first; a value belongs to the last zone whose lower bound it reaches).
- **User wants to delete an old zone system** → confirm, then `deleteZoneSystem(systemId)`.
- **Profile already complete** → after persisting threshold, exit cleanly. No need to re-run onboarding.
