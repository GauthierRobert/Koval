#!/usr/bin/env python3
"""Seed a local Koval backend with test personas for the MCP headless evaluation.

Creates (directly in Mongo) an athlete, a second athlete, a coach and an OAuth client, mints
session + MCP JWTs with the backend's JWT_SECRET, then uses the REST API to build the
relationships (coach invite redeemed by both athletes, club with members, completed sessions
history). Writes tokens.json next to this file.

Usage: JWT_SECRET=... python3 seed.py [--api http://localhost:8080] [--mongo mongodb://localhost:27017]
"""
import argparse, datetime as dt, json, os, random, sys, time
import jwt, requests
from pymongo import MongoClient

ap = argparse.ArgumentParser()
ap.add_argument("--api", default="http://localhost:8080")
ap.add_argument("--mongo", default="mongodb://localhost:27017")
ap.add_argument("--db", default="training-planner")
ap.add_argument("--suffix", default="", help="appended to persona ids so a reseed never hits backend caches keyed by user id")
args = ap.parse_args()
SECRET = os.environ["JWT_SECRET"]
db = MongoClient(args.mongo)[args.db]
now = dt.datetime.now(dt.timezone.utc)

PERSONAS = {
    "athlete": dict(_id="eval-athlete" + args.suffix, displayName="Alice Martin", role="ATHLETE", ftp=250, weightKg=62,
                    functionalThresholdPace=270, criticalSwimSpeed=100),
    "athlete2": dict(_id="eval-athlete2" + args.suffix, displayName="Bob Dupont", role="ATHLETE", ftp=290, weightKg=75,
                     functionalThresholdPace=255, criticalSwimSpeed=95),
    "coach": dict(_id="eval-coach" + args.suffix, displayName="Claire Coach", role="COACH", ftp=230, weightKg=58,
                  functionalThresholdPace=280, criticalSwimSpeed=105),
}
CLIENT_ID = "eval-mcp-client" + args.suffix

for key, p in PERSONAS.items():
    doc = dict(p, authProvider="GOOGLE", googleId=f"g-{p['_id']}", email=f"{p['_id']}@example.test",
               emailVerified=True, tokenVersion=0, alias=p["displayName"].split()[0].lower(),
               createdAt=now, lastLogin=now, cguAcceptedAt=now, cguVersion="1",
               _class="com.koval.trainingplannerbackend.auth.User")
    db.users.replace_one({"_id": p["_id"]}, doc, upsert=True)
db.oauth_clients.replace_one({"clientId": CLIENT_ID}, {
    "clientId": CLIENT_ID, "clientName": "MCP headless eval", "redirectUris": ["http://localhost/cb"],
    "userId": PERSONAS["coach"]["_id"], "createdAt": now}, upsert=True)


def token(uid, mcp):
    p = PERSONAS[next(k for k, v in PERSONAS.items() if v["_id"] == uid)]
    claims = {"sub": uid, "role": p["role"], "name": p["displayName"], "tv": 0,
              "iat": int(time.time()), "exp": int(time.time()) + 7 * 86400}
    if mcp:
        claims.update(scope="mcp", cid=CLIENT_ID)
    return jwt.encode(claims, SECRET, algorithm="HS256")


tokens = {k: {"session": token(p["_id"], False), "mcp": token(p["_id"], True), "userId": p["_id"]}
          for k, p in PERSONAS.items()}


def api(who, method, path, body=None):
    r = requests.request(method, args.api + path, json=body,
                         headers={"Authorization": f"Bearer {tokens[who]['session']}"}, timeout=30)
    if r.status_code >= 400:
        sys.exit(f"{method} {path} as {who} -> {r.status_code} {r.text[:400]}")
    return r.json() if r.text else None


# Coach <-> athletes
grp = api("coach", "POST", "/api/groups", {"name": "Elite", "maxAthletes": 20})
code = api("coach", "POST", "/api/coach/invite-codes", {"groups": [grp["id"]], "maxUses": 10, "code": None})
for a in ("athlete", "athlete2"):
    api(a, "POST", "/api/coach/redeem-invite", {"code": code["code"]})

# Club: coach owns it, both athletes join (approve when pending)
club = api("coach", "POST", "/api/clubs", {"name": "Eval Cycling Club", "description": "Club de test MCP",
                                           "location": "Namur", "visibility": "PUBLIC"})
for a in ("athlete", "athlete2"):
    api(a, "POST", f"/api/clubs/{club['id']}/join")
for m in api("coach", "GET", f"/api/clubs/{club['id']}/members/pending") or []:
    api("coach", "POST", f"/api/clubs/{club['id']}/members/{m.get('membershipId') or m.get('id')}/approve")

# Two upcoming club sessions (Saturday group ride, Sunday ride to be cancelled in a scenario)
sessions = {}
for key, when, title in (("sat", "2026-12-12T09:00:00", "Sortie club du samedi"),
                         ("sun", "2026-12-13T09:30:00", "Sortie club du dimanche")):
    s = api("coach", "POST", f"/api/clubs/{club['id']}/sessions",
            {"category": "SCHEDULED", "title": title, "sport": "CYCLING", "scheduledAt": when,
             "location": "Place d'Armes, Namur", "durationMinutes": 120, "description": "Groupe 28-30 km/h"})
    sessions[key] = s["id"]

# A workout in Alice's library that a scenario edits in place (updateTraining)
sweet = api("athlete", "POST", "/api/trainings", {
    "sportType": "CYCLING", "title": "Sweet spot 3x15", "trainingType": "SWEET_SPOT", "blocks": [
        {"type": "WARMUP", "durationSeconds": 900, "label": "Warmup", "intensityTarget": 60},
        {"repetitions": 3, "restDurationSeconds": 300, "restIntensity": 55,
         "elements": [{"type": "INTERVAL", "durationSeconds": 900, "label": "Sweet spot", "intensityTarget": 88}]},
        {"type": "COOLDOWN", "durationSeconds": 600, "label": "Cooldown", "intensityTarget": 50}]})

# Six weeks of completed rides/runs for both athletes so analytics have data
random.seed(7)
for a, ftp in (("athlete", 250), ("athlete2", 290)):
    for d in range(42, 0, -1):
        if d % 7 in (0, 4):
            continue
        day = (now - dt.timedelta(days=d)).replace(hour=7, minute=0, second=0, microsecond=0)
        run = d % 7 == 2
        dur = random.choice([3600, 4500, 5400, 7200]) if not run else random.choice([2400, 3000, 3600])
        body = {"title": ("Endurance run" if run else random.choice(
                    ["Endurance ride", "Sweet spot 3x15", "VO2 5x4", "Long ride"])),
                "completedAt": day.strftime("%Y-%m-%dT%H:%M:%S"), "totalDurationSeconds": dur,
                "sportType": "RUNNING" if run else "CYCLING",
                "avgPower": 0 if run else round(ftp * random.uniform(0.62, 0.82)),
                "avgHR": random.randint(130, 155), "avgCadence": 88 if not run else 172,
                "avgSpeed": 3.3 if run else 8.6, "totalDistance": dur * (3.3 if run else 8.6),
                "rpe": random.randint(4, 8), "blockSummaries": []}
        api(a, "POST", "/api/sessions", body)

out = {"clubId": club["id"], "clubSessions": sessions, "sweetSpotId": sweet["id"],"inviteCode": code["code"], **tokens}
name = "tokens.json" if args.db == "training-planner" else f"tokens-{args.db}.json"
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), name)
json.dump(out, open(path, "w"), indent=2)
print("seeded; tokens ->", path, "club", club["id"])
