#!/usr/bin/env python3
"""Call every Koval MCP tool once, directly over JSON-RPC (no model), as the right persona.

Runs against a freshly seeded database (seed.py). Each call passes only the arguments a client
would naturally send: optional parameters are omitted, which also verifies that the published
input schemas do not mark them required. Prints one PASS/FAIL line per tool and a coverage check
(tools listed by the server but never called).

Usage: python3 smoke_tools.py [--url http://localhost:8080/mcp/sse]
"""
import argparse, json, os, sys
from mcp_client import Mcp

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument("--url", default="http://localhost:8080/mcp/sse")
ap.add_argument("--tokens", default="tokens.json")
args = ap.parse_args()
ctx = json.load(open(os.path.join(HERE, args.tokens)))
ath, coach = Mcp(args.url, ctx["athlete"]["mcp"]), Mcp(args.url, ctx["coach"]["mcp"])
results, called = [], set()


def call(client, tool, arguments, expect_error=False):
    called.add(tool)
    try:
        r = client.call(tool, arguments)
    except Exception as e:  # JSON-RPC level error
        results.append((tool, False, f"rpc error {e}"))
        return None
    text = " ".join(c.get("text", "") for c in r.get("content", []) if c.get("type") == "text")
    is_err = r.get("isError") or text.lstrip('"').startswith("Error")
    ok = is_err if expect_error else not is_err
    results.append((tool, ok, text[:160].replace("\n", " ")))
    try:
        return json.loads(text)
    except ValueError:
        return text


def first_id(obj, *keys):
    if isinstance(obj, list):
        obj = obj[0] if obj else {}
    for k in keys:
        if isinstance(obj, dict) and obj.get(k):
            return obj[k]
    return None


A2, C = ctx["athlete2"]["userId"], ctx["clubId"]
WORKOUT = {"title": "Smoke 4x5", "sportType": "CYCLING", "blocks": [
    {"type": "WARMUP", "durationSeconds": 600, "label": "WU", "intensityTarget": 60},
    {"repetitions": 4, "restDurationSeconds": 180, "restIntensity": 50,
     "elements": [{"type": "INTERVAL", "durationSeconds": 300, "label": "VO2", "intensityTarget": 110}]},
    {"type": "COOLDOWN", "durationSeconds": 600, "label": "CD", "intensityTarget": 50}]}

# ---- athlete: profile, history, analytics
call(ath, "updateProfile", {"ftp": 252})
call(ath, "getAthleteContext", {})
call(ath, "updateMyContext", {"sections": {"Disponibilités": "8 h/semaine, repos le lundi"}})
sess = call(ath, "getSessions", {})
sid = first_id(sess, "id", "sessionId")
call(ath, "getSessionDetail", {"sessionId": sid})
call(ath, "getSessionBlocks", {"sessionId": sid})
call(ath, "setSessionRpe", {"sessionId": sid, "rpe": 6})
call(ath, "publishSessionAnalysis", {"sessionId": sid, "summary": "Bonne séance", "body": "## Analyse\nRAS"})
call(ath, "getPmcData", {"from": "2026-10-20", "to": "2026-12-04"})
call(ath, "getVolume", {"from": "2026-10-20", "to": "2026-12-04", "groupBy": "week"})
call(ath, "getBestPowerCurve", {"from": "2026-10-20", "to": "2026-12-04"})
call(ath, "getSessionPowerCurve", {"sessionId": sid})
call(ath, "getPersonalRecords", {})
call(ath, "evaluateTrainingResponse", {})
# ---- athlete: workouts & calendar
tr = call(ath, "createTraining", WORKOUT)
tid = first_id(tr, "id", "trainingId")
call(ath, "getTraining", {"trainingId": tid})
upd = call(ath, "updateTraining", {"trainingId": tid, "title": "Smoke 4x5 v2"})
assert isinstance(upd, dict) and upd.get("title") == "Smoke 4x5 v2" and upd.get("sport") == "CYCLING", upd
call(ath, "queryTrainings", {})
sw = call(ath, "scheduleTraining", {"trainingId": tid, "date": "2026-12-08"})
swid = first_id(sw, "id", "scheduledWorkoutId")
call(ath, "getSchedule", {"from": "2026-12-07", "to": "2026-12-13"})
call(ath, "getScheduledWorkoutDetail", {"scheduledWorkoutId": swid})
call(ath, "rescheduleWorkout", {"scheduledWorkoutId": swid, "newDate": "2026-12-09"})
call(ath, "unassignWorkout", {"scheduledWorkoutId": swid})
sw2 = call(ath, "scheduleTraining", {"trainingId": tid, "date": "2026-12-03"})
call(ath, "linkSessionToScheduled", {"sessionId": sid, "scheduledWorkoutId": first_id(sw2, "id")})
# ---- athlete: plans
pl = call(ath, "createPlan", {"title": "Smoke plan", "description": "test", "sportType": "CYCLING",
                              "startDate": "2026-12-07", "durationWeeks": 2})
pid = first_id(pl, "id", "planId")
call(ath, "addDayToPlan", {"planId": pid, "weekNumber": 1, "dayOfWeek": "TUESDAY", "trainingId": tid})
call(ath, "addDayToPlan", {"planId": pid, "weekNumber": 2, "dayOfWeek": "THURSDAY", "trainingId": tid})
call(ath, "removeDayFromPlan", {"planId": pid, "weekNumber": 2, "dayOfWeek": "THURSDAY"})
call(ath, "updatePlan", {"planId": pid, "title": "Smoke plan v2"})
call(ath, "getPlan", {"planId": pid})
call(ath, "setPlanStatus", {"planId": pid, "status": "ACTIVE", "startDate": "2026-12-07"})
call(ath, "listPlans", {})
call(ath, "getPlanProgress", {"planId": pid})
call(ath, "getPlanAnalytics", {"planId": pid})
# ---- athlete: races & goals
race = call(ath, "createRace", {"title": "Smoke 70.3", "sport": "TRIATHLON", "scheduledDate": "2027-06-13",
                                "location": "Namur", "country": "Belgium", "distance": "1.9km / 90km / 21.1km"})
rid = first_id(race, "id", "raceId")
call(ath, "searchRaces", {"query": "Smoke"})
call(ath, "getRace", {"raceId": rid})
goal = call(ath, "createGoal", {"title": "Smoke goal", "sport": "TRIATHLON", "priority": "A"})
gid = first_id(goal, "id", "goalId")
call(ath, "linkRaceToGoal", {"raceId": rid, "goalId": gid})
call(ath, "updateGoal", {"goalId": gid, "priority": "B"})
call(ath, "getGoal", {"goalId": gid})
# ---- athlete: zones
zs = call(ath, "createZoneSystem", {"name": "Smoke run zones", "sportType": "RUNNING", "referenceType": "THRESHOLD_PACE",
                                    "referenceName": "Allure seuil", "zones": [
                                        {"label": "Z1", "low": 0, "high": 80}, {"label": "Z2", "low": 80, "high": 90},
                                        {"label": "Z3", "low": 90, "high": 100}, {"label": "Z4", "low": 100, "high": 106},
                                        {"label": "Z5", "low": 106, "high": 130}]})
zid = first_id(zs, "id")
call(ath, "getZoneSystem", {"systemId": zid})
call(ath, "resolveZone", {"systemId": zid, "value": 290, "referenceValue": 270})
call(ath, "deleteZoneSystem", {"zoneSystemId": zid})
# ---- coach
ath_list = call(coach, "listAthletes", {})
call(coach, "getAthleteContext", {"athleteId": A2})
call(coach, "getSessions", {"athleteId": A2})
call(coach, "getPmcData", {"from": "2026-11-01", "to": "2026-12-04", "athleteId": A2})
call(coach, "setAthleteCoachingContext", {"athleteId": A2, "sections": {"Objectif": "Ironman juin 2027"}})
call(coach, "appendCoachNote", {"athleteId": A2, "body": "Bonne semaine, garde le rythme."})
ctr = call(coach, "createTraining", WORKOUT)
ctid = first_id(ctr, "id", "trainingId")
call(coach, "assignTraining", {"trainingId": ctid, "athleteIds": [A2], "scheduledDate": "2026-12-10"})
call(ath, "assignTraining", {"trainingId": tid, "athleteIds": [A2], "scheduledDate": "2026-12-10"}, expect_error=True)
# ---- club
clubs = call(ath, "listMyClubs", {})
assert first_id(clubs, "id") == C, clubs
call(coach, "getClub", {"clubId": C})
call(coach, "listClubMembers", {"clubId": C})
call(ath, "listClubSessions", {"clubId": C, "from": "2026-12-05", "to": "2026-12-14"})
call(coach, "linkTrainingToSession", {"clubId": C, "sessionId": ctx["clubSessions"]["sat"], "trainingId": ctid})
call(ath, "cancelSession", {"clubId": C, "sessionId": ctx["clubSessions"]["sun"], "reason": "x"}, expect_error=True)
call(coach, "cancelSession", {"clubId": C, "sessionId": ctx["clubSessions"]["sun"], "reason": "Verglas"})
call(ath, "createClubSession", {"clubId": C, "title": "x", "sport": "CYCLING", "scheduledAt": "2026-12-19T10:00:00"},
     expect_error=True)
ns = call(coach, "createClubSession", {"clubId": C, "title": "Smoke ride", "sport": "CYCLING",
                                       "scheduledAt": "2026-12-19T10:00:00"})
nsid = first_id(ns, "id")
call(coach, "createRecurringSession", {"clubId": C, "title": "Smoke Tuesday", "sport": "RUNNING",
                                       "dayOfWeek": "TUESDAY", "timeOfDay": "19:00"})
call(ath, "joinClubSession", {"sessionId": nsid})
call(ath, "leaveClubSession", {"sessionId": nsid})
# ---- deletes last
call(ath, "deleteGoal", {"goalId": gid})
call(ath, "deleteSession", {"sessionId": sid})
call(coach, "deleteTraining", {"trainingId": ctid})

listed = {t["name"] for t in ath.tools()}
fails = [r for r in results if not r[1]]
for tool, ok, msg in results:
    print(f"{'PASS' if ok else 'FAIL'}  {tool:26} {msg}")
print(f"\n{len(results) - len(fails)}/{len(results)} calls passed; tools covered {len(called & listed)}/{len(listed)}"
      + (f"; never called: {sorted(listed - called)}" if listed - called else ""))
sys.exit(1 if fails else 0)
