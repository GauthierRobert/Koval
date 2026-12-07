# Reference — Default Zones

Koval's built-in zones, used when the coach has **no `defaultZoneSystem`** in their profile and `getAthleteContext` → `zoneSystems` has no power/pace default for that sport. If the coach has one, use its bounds and targets instead and ignore this file.

Used by `create-workout.md`, `build-plan.md`, `assign-workout.md`, and any other workflow that needs to label a block, pick a `zoneTarget`, or set an `intensityTarget` when neither the coach nor the request specified one.

Trainings stay generic — these are % of FTP / threshold-pace speed / CSS speed, so the same template applies to every athlete at assign time. If the coach's signature templates in `coach-profile.md` override any of these, prefer the coach profile.

## How to use this file

1. Look up the sport table below.
2. Map the coach's intent (or the zone label they referenced) to a row.
3. Use `Zone` for `zoneTarget` and the block `label`.
4. **Only if `intensityTarget` was not given** → use the `Target` column as `intensityTarget`. It is exactly what Koval stores when a block only says `zoneTarget: "Z2"` (or `Z2` in notation), so both paths give the same workout.
5. Do NOT set `zoneSystemId` — there isn't one. Just use the label.

These tables are the same as `getAthleteContext` → `defaultZones` (the server's built-in zones); if they ever differ, the server wins.

## Units and boundaries (all sports)

- Cycling bounds are **% of FTP**.
- Running bounds are **% of threshold-pace SPEED** and swimming bounds **% of CSS SPEED**: **higher % = faster**. A pace slower than threshold is *below* 100 % (4:50/km against a 4:30/km threshold = 93 %, Z3), never above. To place a pace, call `resolveZone` rather than computing it.
- A value belongs to the **last zone whose lower bound it reaches**: 90 % FTP is Z3, 91 % is Z4, and 90.5 % (between 76-90 and 91-105) is still Z3. Below the first zone → the first zone; above the last → the last.
- A range written `151+` has no upper limit.

---

## Cycling (% FTP)

| Zone | Range   | Target | Name            | Typical intent                         |
|------|---------|--------|-----------------|----------------------------------------|
| Z1   | 0-55    | 50     | Active Recovery | Recovery spin, cooldown                |
| Z2   | 56-75   | 65     | Endurance       | Long aerobic, base                     |
| Z3   | 76-90   | 83     | Tempo           | Tempo, lower sweet spot                |
| Z4   | 91-105  | 98     | Threshold       | FTP intervals, 2x20, 4x10              |
| Z5   | 106-120 | 113    | VO2max          | 5x5, 4x4, 3x3                          |
| Z6   | 121-150 | 135    | Anaerobic       | 30/30s, 1-min repeats                  |
| Z7   | 151+    | 175    | Neuromuscular   | All-out sprints (≤15s)                 |

Sweet spot (88-94 % FTP) straddles the Z3/Z4 border — use `intensityTarget: 91` and label `"Sweet Spot"` when asked for it.

## Running (% threshold-pace speed — higher % = faster)

| Zone | Range   | Target | Name      | Typical intent                          |
|------|---------|--------|-----------|-----------------------------------------|
| Z1   | 0-75    | 70     | Easy      | Recovery jog, easy run, walk-run        |
| Z2   | 76-85   | 80     | Endurance | Conversational long run                 |
| Z3   | 86-95   | 90     | Tempo     | Marathon to half-marathon pace          |
| Z4   | 96-105  | 100    | Threshold | Threshold / ~10k pace, cruise intervals |
| Z5   | 106+    | 110    | VO2max    | 5k-3k pace and faster, hills, strides   |

Running has **five** zones: anything above threshold, including 1500 m pace and sprints, is Z5 (set `intensityTarget` above 110 for shorter, faster reps). Set `cadenceTarget` ≈ 170-180 spm for Z3+ unless asked otherwise.

## Swimming (% CSS speed — higher % = faster)

| Zone | Range   | Target | Name            | Typical intent                          |
|------|---------|--------|-----------------|-----------------------------------------|
| Z1   | 80-87   | 84     | Recovery        | Easy swim, technique, drills            |
| Z2   | 88-93   | 90     | Endurance       | Long aerobic sets (400m+ reps)          |
| Z3   | 94-100  | 97     | Tempo           | Sub-CSS sustained, race-pace endurance  |
| Z4   | 101-105 | 103    | Threshold       | CSS sets (100s, 200s)                   |
| Z5   | 106-145 | 112    | VO2max / Sprint | Short fast reps (≤50m), race finishes   |

Swim cadence (`cadenceTarget`) = strokes per minute, typical 50-80. Nothing in the pool goes below 80 % of CSS speed: easy swimming is Z1, not 50-60 %.

## Warm-up and cool-down defaults

A notation `W` / `C` without a target (and the builder presets) use: cycling 55 % / 50 %, running 70 % / 68 %, swimming 84 % / 82 %. Use the same values when you write a warm-up or cool-down without a requested intensity.

---

## Intent → zone mapping (when the request is vague)

| Coach says…                            | Cycling       | Running | Swimming |
|----------------------------------------|---------------|---------|----------|
| recovery / easy spin / shake-out       | Z1            | Z1      | Z1       |
| endurance / aerobic / base / Z2        | Z2            | Z2      | Z2       |
| tempo / steady                         | Z3            | Z3      | Z3       |
| sweet spot                             | 91 % (Z3/Z4)  | —       | —        |
| threshold / FTP / sustained effort     | Z4            | Z4      | Z4       |
| VO2max / VO2                           | Z5            | Z5      | Z5       |
| anaerobic / hard intervals             | Z6            | Z5      | Z5       |
| sprint / neuromuscular / all-out       | Z7            | Z5      | Z5       |
| warmup / cooldown                      | Z1→Z2         | Z1→Z2   | Z1       |

- A block-level `intensityTarget` given in the request overrides the `Target` column.
- For `RAMP` blocks, take `intensityStart` from the lower zone and `intensityEnd` from the upper one (e.g. bike warm-up Z1→Z3: 50 → 80).

---

## Heart rate (analysis only)

Heart-rate zones classify **completed sessions** (time in zone, intensity distribution, hrTSS). They are **never workout targets**: workout `intensityTarget` and `zoneTarget` are always % of FTP / pace / CSS, and notation rejects HR targets. When someone asks for "a Z2 heart-rate ride", prescribe the power/pace Z2 and add a description such as "keep HR under <Z2 top> bpm" computed from the table and `subject.lthr` (or `subject.maxHr` for swimming).

A sport has two independent defaults: one power/pace zone system and one heart-rate zone system. Making an HR system the default never replaces the power/pace default.

### Cycling heart rate (% LTHR, Friel)

| Zone | Range   | Name               |
|------|---------|--------------------|
| Z1   | 0-80    | Recovery           |
| Z2   | 81-89   | Aerobic            |
| Z3   | 90-93   | Tempo              |
| Z4   | 94-99   | Sub-threshold      |
| Z5a  | 100-102 | Super-threshold    |
| Z5b  | 103-106 | Aerobic capacity   |
| Z5c  | 107-130 | Anaerobic capacity |

### Running heart rate (% LTHR, Friel)

| Zone | Range   | Name               |
|------|---------|--------------------|
| Z1   | 0-84    | Recovery           |
| Z2   | 85-89   | Aerobic            |
| Z3   | 90-94   | Tempo              |
| Z4   | 95-99   | Sub-threshold      |
| Z5a  | 100-102 | Super-threshold    |
| Z5b  | 103-106 | Aerobic capacity   |
| Z5c  | 107-130 | Anaerobic capacity |

### Swimming heart rate (% max HR)

| Zone | Range   | Name      |
|------|---------|-----------|
| Z1   | 0-60    | Recovery  |
| Z2   | 61-70   | Endurance |
| Z3   | 71-80   | Tempo     |
| Z4   | 81-90   | Threshold |
| Z5   | 91-100  | VO2max    |
