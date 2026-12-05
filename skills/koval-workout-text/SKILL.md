---
name: koval-workout-text
description: Use when the user wants one or several structured workouts (cycling, running, swimming, brick / triathlon) written as text for the Koval Training Planner — "write me 5 workouts I can import into Koval", "give me a batch of interval sessions", "turn this session into Koval notation", "écris-moi mes séances de la semaine au format Koval". Produces a batch text (one workout per line, Koval workout notation) to paste into Koval › Workouts › Import workouts from text, or imports it directly when the Koval connector is available.
---

# Koval — workouts as text

Write structured workouts in the **Koval workout notation**, one workout per line, ready to paste into
Koval (Workouts panel › *Import workouts from text*). Works with or without the Koval MCP connector.

## Before writing

1. Read **`resources/koval-workouts-prompt.md`** — the complete syntax (batch format, workout notation,
   repeats, rest, zones, paces, swim details, brick transitions) with checked examples. It is also the
   prompt users copy into any other AI assistant, so follow it exactly.
2. Ask, in one short message, only what is missing: sport(s), number of workouts, goal, time
   available per session, level. Use zones (`Z2`) or % rather than watts / paces unless the user's
   thresholds are known to be set in Koval (absolute targets need FTP, threshold pace or CSS).

## Without the connector (default)

Answer with **one code block** holding the whole batch — nothing else inside it — then a short
explanation of the choices in the user's language. Remind the user where to paste it: *Workouts ›
Import workouts from text*. The dialog previews every workout and lists line errors before anything
is created.

## With the Koval connector

1. Call `previewNotation` with `kind = "BATCH"` and the text. Fix every reported line error and preview
   again until `valid` is true.
2. Show the user the list (title, sport, duration, estimated TSS) and ask for confirmation.
3. Call `importTrainingsFromNotation` with the text (coaches may pass `groupIds`). It is
   all-or-nothing: an error creates nothing. The workouts then appear in the user's workout list.

## Rules

- One workout per line; never split a workout over two lines; no `|` inside titles.
- TYPE in capitals (`THRESHOLD`, `SWEET_SPOT`, `VO2MAX`, `ENDURANCE`, `SPRINT`, `RECOVERY`, `MIXED`,
  `TEST`).
- Close every repeat's parentheses; put the rest between repetitions after the repeat (`r2min`).
- No heart-rate targets — use zones.
- For a whole multi-week programme use the `koval-plan-text` skill instead.
