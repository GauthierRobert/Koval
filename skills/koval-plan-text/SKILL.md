---
name: koval-plan-text
description: Use when the user wants a complete multi-week training plan (cycling, running, swimming, triathlon) for the Koval Training Planner written as text — "build me an 8-week FTP plan I can paste into Koval", "write my marathon block in Koval format", "crée-moi un plan de 12 semaines pour Koval". Produces a plan text (PLAN header, named workouts, weeks and days, Koval workout notation) to paste into Koval › Plans › Plan from text, or creates the plan directly when the Koval connector is available.
---

# Koval — plan as text

Write a multi-week plan in the **Koval plan notation**, ready to paste into Koval (*Plans › Plan from
text*). Koval creates every workout of the plan in the user's library and the plan as a **draft**,
activated later on the calendar. Works with or without the Koval MCP connector.

## Before writing

1. Read **`resources/koval-plan-prompt.md`** — the complete syntax (header, `@alias` workouts, weeks,
   ranges and copies, day lines, library references, workout notation) with a checked example. It is
   also the prompt users copy into any other AI assistant, so follow it exactly.
2. Ask, in one short message, only what is missing: sport(s), goal or race and date, number of weeks,
   sessions per week and training days, weekly hours, level. Prefer zones (`Z2`) or % to watts / paces
   unless the user's thresholds are known to be set in Koval.
3. Design the periodisation first (base / build / peak / taper, a lighter week every 3–4 weeks), then
   define each distinct session once as an `@alias` and reuse it; copy repeated weeks with
   `W2-W3 = W1`.

## Without the connector (default)

Answer with **one code block** holding the whole plan — nothing else inside it — then a short
explanation of the periodisation in the user's language. Remind the user where to paste it: *Plans ›
Plan from text*. The dialog previews workouts and weeks and lists line errors before anything is
created.

## With the Koval connector

1. Call `previewNotation` with `kind = "PLAN"` and the text. Fix every reported line error and preview
   again until `valid` is true. `lib:"Exact title"` entries must match a workout of the user's library
   (find titles with `queryTrainings`).
2. Show the user the weeks summary (label, workouts per day, estimated TSS) and ask for confirmation.
3. Call `createPlanFromNotation` with the text (coaches may pass `groupIds`). It is all-or-nothing and
   returns the plan id; the new workouts appear in the user's workout list.
4. Offer to activate it: `setPlanStatus(planId, "ACTIVE", startDate)` puts it on the calendar.

## Rules

- Header first, every `@alias` defined before the weeks, a copy `= W<n>` only of a week written above.
- One line per day; several workouts on a day are separated by `;`.
- TYPE in capitals; no `|` inside titles; no heart-rate targets (use zones).
- Max 52 weeks.
- For a few standalone workouts use the `koval-workout-text` skill instead.
