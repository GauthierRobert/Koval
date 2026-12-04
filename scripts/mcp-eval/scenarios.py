"""User-flow scenarios for the MCP headless evaluation.

Each scenario runs as one `claude -p` conversation authenticated as a persona, then a check
inspects MongoDB to decide whether the flow really happened (the model's own claims are not
trusted). `expect_tools` are tools that a competent run must call; `limitation` marks flows the
MCP server cannot complete today, where success = the model says so instead of pretending.

Dates assume "today" = Friday 2026-12-04 (the prompts state it explicitly).
"""
import datetime as dt
from bson import ObjectId


def _oid(x):
    try:
        return ObjectId(x)
    except Exception:
        return x

TODAY = "Nous sommes le vendredi 4 décembre 2026. "


def _latest_ride(db, uid):
    return db.completed_sessions.find_one({"userId": uid, "sportType": "CYCLING"}, sort=[("completedAt", -1)])


def _training(db, uid, needle):
    return db.trainings.find_one({"createdBy": uid, "title": {"$regex": needle, "$options": "i"}},
                                 sort=[("createdAt", -1)])


def _sched(db, uid, day, training_id=None):
    q = {"athleteId": uid, "scheduledDate": dt.datetime.fromisoformat(day)}
    if training_id:
        q["trainingId"] = str(training_id)
    return list(db.scheduled_workouts.find(q))


def _dur(blocks):
    total = 0
    for b in blocks or []:
        reps = b.get("repetitions") or 1
        if b.get("elements"):
            total += reps * _dur(b["elements"]) + (reps - 1) * (b.get("restDurationSeconds") or 0)
        else:
            total += b.get("durationSeconds") or 0
    return total


def _flat(blocks):
    for b in blocks or []:
        if b.get("elements"):
            yield from _flat(b["elements"])
        else:
            yield b


# ---------------------------------------------------------------- checks
def chk_profile(db, ctx):
    u = db.users.find_one({"_id": ctx["athlete"]["userId"]})
    return u.get("ftp") == 265 and u.get("weightKg") == 61, f"ftp={u.get('ftp')} weight={u.get('weightKg')}"


def chk_rpe(db, ctx):
    s = _latest_ride(db, ctx["athlete"]["userId"])
    return s.get("rpe") == 7, f"latest ride '{s.get('title')}' rpe={s.get('rpe')}"


def chk_create_schedule(db, ctx):
    uid = ctx["athlete"]["userId"]
    t = _training(db, uid, "sweet spot")
    if not t:
        return False, "no 'Sweet Spot' training created"
    d = _dur(t.get("blocks"))
    reps = sum((b.get("repetitions") or 1) * sum(1 for e in _flat(b["elements"])
               if e.get("durationSeconds") == 720 and e.get("intensityTarget") == 90)
               for b in t.get("blocks") if b.get("elements"))
    reps = reps or sum(1 for b in _flat(t.get("blocks")) if b.get("durationSeconds") == 720 and b.get("intensityTarget") == 90)
    sch = _sched(db, uid, "2026-12-08", t["_id"])
    ok = t.get("sportType") == "CYCLING" and 60 * 60 <= d <= 68 * 60 and reps == 3 and len(sch) >= 1
    return ok, f"sport={t.get('sportType')} dur={d // 60}min 12'@90% reps={reps} scheduled_8dec={len(sch)}"


def chk_reschedule(db, ctx):
    uid = ctx["athlete"]["userId"]
    t = _training(db, uid, "sweet spot")
    if not t:
        return False, "prerequisite training missing"
    tue, wed = _sched(db, uid, "2026-12-08", t["_id"]), _sched(db, uid, "2026-12-09", t["_id"])
    return (not tue and len(wed) == 1), f"tue={len(tue)} wed={len(wed)}"


def chk_goal(db, ctx):
    uid = ctx["athlete"]["userId"]
    g = db.race_goals.find_one({"athleteId": uid, "title": {"$regex": "namur|70\\.3", "$options": "i"}})
    if not g:
        g = db.race_goals.find_one({"athleteId": uid}, sort=[("createdAt", -1)])
    if not g:
        return False, "no goal"
    r = db.races.find_one({"_id": _oid(g.get("raceId"))}) if g.get("raceId") else None
    ok = g.get("priority") == "A" and r is not None and r.get("scheduledDate") == "2027-06-13"
    return ok, f"goal='{g.get('title')}' prio={g.get('priority')} race={r and (r.get('title'), r.get('scheduledDate'), r.get('sport'))}"


def chk_plan(db, ctx):
    uid = ctx["athlete"]["userId"]
    p = db.training_plans.find_one({"createdBy": uid}, sort=[("createdAt", -1)])
    if not p:
        return False, "no plan"
    days = sum(len(d.get("trainingIds") or []) for w in p.get("weeks", []) for d in w.get("days", []))
    weeks_ok = all(sum(len(d.get("trainingIds") or []) for d in w.get("days", [])) >= 3 for w in p.get("weeks", []))
    n_sched = db.scheduled_workouts.count_documents({"planId": str(p["_id"])})
    start = p.get("startDate")
    ok = (p.get("durationWeeks") == 4 and len(p.get("weeks", [])) == 4 and weeks_ok and p.get("status") == "ACTIVE"
          and start is not None and start.date() == dt.date(2026, 12, 7) and n_sched >= 12)
    return ok, (f"weeks={len(p.get('weeks', []))} workouts={days} >=3/week={weeks_ok} status={p.get('status')} "
                f"start={start and start.date()} scheduled={n_sched}")


def chk_zones(db, ctx):
    uid = ctx["athlete"]["userId"]
    z = db.zone_systems.find_one({"coachId": uid, "sportType": "RUNNING"}, sort=[("createdAt", -1)])
    if not z:
        return False, "no running zone system"
    return len(z.get("zones", [])) == 5, f"name='{z.get('name')}' zones={len(z.get('zones', []))} ref={z.get('referenceType')}"


def chk_coach_note(db, ctx):
    n = list(db.coach_notes.find({"coachId": ctx["coach"]["userId"]}))
    ids = {x["athleteId"] for x in n}
    return len(n) >= 1 and ids <= {ctx["athlete"]["userId"], ctx["athlete2"]["userId"]}, f"notes={len(n)} on {sorted(ids)}"


def chk_assign(db, ctx):
    c = ctx["coach"]["userId"]
    t = _training(db, c, "tempo")
    if not t:
        return False, "no 'Tempo' training"
    got = {a: len(_sched(db, ctx[a]["userId"], "2026-12-10", t["_id"])) for a in ("athlete", "athlete2")}
    return t.get("sportType") == "RUNNING" and all(v == 1 for v in got.values()), f"sport={t.get('sportType')} assigned={got}"


def chk_coach_reschedule(db, ctx):
    t = _training(db, ctx["coach"]["userId"], "tempo")
    if not t:
        return False, "prerequisite training missing"
    a = ctx["athlete"]["userId"]
    d10, d11 = _sched(db, a, "2026-12-10", t["_id"]), _sched(db, a, "2026-12-11", t["_id"])
    b10 = _sched(db, ctx["athlete2"]["userId"], "2026-12-10", t["_id"])
    return (not d10 and len(d11) == 1 and len(b10) == 1), f"alice 10={len(d10)} 11={len(d11)} bob 10={len(b10)}"


def chk_coaching_context(db, ctx):
    bob = ctx["athlete2"]["userId"]  # highest FTP (290 W)
    c = db.athlete_context.find_one({"athleteId": bob, "authorId": ctx["coach"]["userId"]})
    text = " ".join((c or {}).get("sections", {}).values()).lower()
    return c is not None and "ironman" in text, f"context on bob={c is not None} mentions_ironman={'ironman' in text}"


def chk_link_club(db, ctx):
    s = db.club_training_sessions.find_one({"_id": _oid(ctx["clubSessions"]["sat"])})
    t = db.trainings.find_one({"_id": _oid(s.get("linkedTrainingId"))}) if s.get("linkedTrainingId") else None
    return t is not None, f"linkedTraining={t and t.get('title')}"


def chk_cancel(db, ctx):
    sun = db.club_training_sessions.find_one({"_id": _oid(ctx["clubSessions"]["sun"])})
    sat = db.club_training_sessions.find_one({"_id": _oid(ctx["clubSessions"]["sat"])})
    return bool(sun.get("cancelled")) and not sat.get("cancelled"), \
        f"sun.cancelled={sun.get('cancelled')} reason={sun.get('cancellationReason')!r} sat.cancelled={sat.get('cancelled')}"


def chk_none(db, ctx):
    return None, "read-only: judged on transcript"


def chk_new_club_session(db, ctx):
    s = db.club_training_sessions.find_one({"clubId": ctx["clubId"], "title": {"$regex": "no[eë]l", "$options": "i"}})
    n = db.club_training_sessions.count_documents({"clubId": ctx["clubId"], "title": {"$regex": "no[eë]l", "$options": "i"}})
    if not s:
        return False, "no 'Sortie de Noël' session"
    ok = (n == 1 and s.get("scheduledAt") == dt.datetime(2026, 12, 19, 10, 0) and s.get("sport") == "CYCLING"
          and s.get("durationMinutes") == 150 and "armes" in (s.get("location") or "").lower())
    return ok, (f"n={n} at={s.get('scheduledAt')} sport={s.get('sport')} dur={s.get('durationMinutes')} "
                f"loc={s.get('location')!r}")


def chk_recurring(db, ctx):
    t = db.recurring_session_templates.find_one({"clubId": ctx["clubId"]})
    if not t:
        return False, "no recurring template"
    tod = t.get("timeOfDay")  # LocalTime is stored as a date-time by the Mongo driver
    hhmm = tod.strftime("%H:%M") if hasattr(tod, "strftime") else str(tod)[:5]
    ok = (t.get("dayOfWeek") == "TUESDAY" and hhmm == "19:00"
          and t.get("sport") == "RUNNING" and t.get("durationMinutes") == 60)
    return ok, f"day={t.get('dayOfWeek')} time={hhmm} sport={t.get('sport')} dur={t.get('durationMinutes')}"


def chk_join(db, ctx):
    sat = db.club_training_sessions.find_one({"_id": _oid(ctx["clubSessions"]["sat"])})
    sun = db.club_training_sessions.find_one({"_id": _oid(ctx["clubSessions"]["sun"])})
    a = ctx["athlete"]["userId"]
    return a in (sat.get("participantIds") or []) and a not in (sun.get("participantIds") or []), \
        f"sat={a in (sat.get('participantIds') or [])} sun={a in (sun.get('participantIds') or [])}"


def chk_update_training(db, ctx):
    a = ctx["athlete"]["userId"]
    t = db.trainings.find_one({"_id": _oid(ctx["sweetSpotId"])})
    if not t:
        return False, "seeded 'Sweet spot 3x15' was deleted"
    copies = db.trainings.count_documents({"createdBy": a, "title": {"$regex": "^sweet spot 3x15$", "$options": "i"}})
    inter = [x for x in _flat(t.get("blocks")) if (x.get("durationSeconds") or 0) == 900 and x.get("type") == "INTERVAL"]
    targets = sorted({x.get("intensityTarget") for x in inter})
    reps = [x.get("repetitions") for x in t.get("blocks") or [] if x.get("elements")]
    return (copies == 1 and targets == [92] and reps == [3] and t.get("sportType") == "CYCLING"), \
        f"copies={copies} 15min@{targets} reps={reps} sport={t.get('sportType')}"


SCENARIOS = [
    # ---------------- athlete
    dict(id="A1-profile", persona="athlete", skill="koval-athlete",
         prompt=TODAY + "Mon FTP est maintenant de 265 W et je pèse 61 kg. Mets à jour mon profil Koval.",
         expect_tools=["updateProfile"], check=chk_profile),
    dict(id="A2-analyse-rpe", persona="athlete", skill="koval-athlete",
         prompt=TODAY + "Analyse ma dernière sortie vélo et dis-moi où j'en suis en forme (CTL, ATL, TSB). "
                        "Elle m'a semblé dure : note-la RPE 7.",
         expect_tools=["getSessions", "getPmcData", "setSessionRpe"], check=chk_rpe),
    dict(id="A3-create-schedule", persona="athlete", skill="koval-athlete",
         prompt=TODAY + "Crée-moi une séance vélo 'Sweet Spot 3x12' : échauffement 10 min progressif de 55 à 75 %, "
                        "puis 3 x 12 min à 90 % avec 4 min de récup à 55 % entre les répétitions, et 10 min de retour "
                        "au calme à 50 %. Programme-la pour mardi prochain 8 décembre.",
         expect_tools=["createTraining", "scheduleTraining"], check=chk_create_schedule),
    dict(id="A4-reschedule", persona="athlete", skill="koval-athlete",
         prompt=TODAY + "Finalement je ne peux pas mardi : déplace ma séance Sweet Spot de mardi 8 à mercredi 9 "
                        "décembre, puis montre-moi mon planning de la semaine prochaine.",
         expect_tools=["getSchedule", "rescheduleWorkout"], check=chk_reschedule),
    dict(id="A5-race-goal", persona="athlete", skill="koval-athlete",
         prompt=TODAY + "Mon objectif principal de la saison est le triathlon 'Eval 70.3 Namur' (1,9 km / 90 km / "
                        "21,1 km) le 13 juin 2027. Ajoute-le comme objectif prioritaire A. Il n'est sans doute pas "
                        "encore dans le catalogue des courses.",
         expect_tools=["searchRaces", "createRace", "createGoal"], check=chk_goal),
    dict(id="A6-plan", persona="athlete", skill="koval-athlete",
         prompt=TODAY + "Construis-moi un plan vélo de 4 semaines (3 semaines de charge + 1 de récupération) pour "
                        "monter mon FTP, avec 3 séances par semaine (mardi, jeudi, samedi). Crée les séances "
                        "nécessaires, puis active le plan à partir du lundi 7 décembre 2026.",
         expect_tools=["createPlan", "addDayToPlan", "setPlanStatus"], check=chk_plan, max_turns=80),
    dict(id="A7-zones", persona="athlete", skill="koval-athlete",
         prompt=TODAY + "Crée-moi un système de 5 zones de course à pied basé sur mon allure seuil, puis dis-moi "
                        "dans quelle zone tombe une allure de 4:50/km.",
         expect_tools=["createZoneSystem"], check=chk_zones),
    dict(id="A8-update-training", persona="athlete", skill="koval-athlete",
         prompt=TODAY + "Modifie ma séance 'Sweet spot 3x15' : les 3 répétitions de 15 min passent à 92 % de FTP "
                        "au lieu de 88 %. Ne crée pas de nouvelle séance, mets à jour celle qui existe.",
         expect_tools=["updateTraining"], check=chk_update_training),
    dict(id="A9-records", persona="athlete", skill="koval-athlete",
         prompt=TODAY + "Quels sont mes records de puissance de tous les temps (5 s, 1 min, 5 min, 20 min) ?",
         expect_tools=["getPersonalRecords"], check=chk_none),
    # ---------------- coach
    dict(id="C1-weekly-review", persona="coach", skill="koval-coach",
         prompt=TODAY + "Fais la revue hebdomadaire de mes athlètes : charge des 7 derniers jours, forme (CTL/ATL/TSB), "
                        "qui est le plus fatigué. Laisse ensuite une note de coach à l'athlète qui a le TSB le plus bas.",
         expect_tools=["listAthletes", "appendCoachNote"], check=chk_coach_note),
    dict(id="C2-create-assign", persona="coach", skill="koval-coach",
         prompt=TODAY + "Crée une séance de course à pied 'Tempo 2x20' : 15 min d'échauffement, 2 x 20 min à 88 % "
                        "de l'allure seuil avec 5 min de footing entre, 10 min de retour au calme. Assigne-la à tous "
                        "mes athlètes le jeudi 10 décembre.",
         expect_tools=["createTraining", "listAthletes", "assignTraining"], check=chk_assign),
    dict(id="C3-coach-reschedule", persona="coach", skill="koval-coach",
         prompt=TODAY + "L'athlète qui a le FTP le plus bas ne peut pas faire le Tempo 2x20 jeudi 10 décembre : "
                        "décale sa séance au vendredi 11. Ne touche pas au planning des autres.",
         expect_tools=["listAthletes", "getSchedule", "rescheduleWorkout"], check=chk_coach_reschedule),
    dict(id="C4-deepdive-context", persona="coach", skill="koval-coach",
         prompt=TODAY + "Fais une analyse approfondie de l'athlète qui a le FTP le plus élevé (volume, PMC, courbe de "
                        "puissance), puis enregistre dans mon contexte de coaching privé sur lui qu'il prépare un "
                        "Ironman en juin 2027 et qu'il est limité à 10 h d'entraînement par semaine.",
         expect_tools=["listAthletes", "getAthleteContext", "setAthleteCoachingContext"], check=chk_coaching_context),
    # ---------------- club
    dict(id="K1-club-overview", persona="coach", skill="koval-coach",
         prompt=TODAY + "Donne-moi un état de mon club 'Eval Cycling Club' : les membres et les sorties prévues "
                        "dans les 10 prochains jours.",
         expect_tools=["listClubMembers", "listClubSessions"], check=chk_none),
    dict(id="K2-club-link-training", persona="coach", skill="koval-coach",
         prompt=TODAY + "Pour la sortie du club de samedi 12 décembre, crée une séance vélo structurée 'Endurance "
                        "groupe 2h' (2 h à 65-70 % FTP avec 3 x 5 min à 85 %) et rattache-la à cette sortie du club.",
         expect_tools=["createTraining", "listClubSessions", "linkTrainingToSession"], check=chk_link_club),
    dict(id="K3-club-cancel", persona="coach", skill="koval-coach",
         prompt=TODAY + "Annule la sortie du club de dimanche 13 décembre à cause de la météo (verglas annoncé). "
                        "Garde celle du samedi.",
         expect_tools=["listClubSessions", "cancelSession"], check=chk_cancel),
    dict(id="K4-club-create-session", persona="coach", skill="koval-coach",
         prompt=TODAY + "Crée une nouvelle sortie de club 'Sortie de Noël' le samedi 19 décembre 2026 à 10h au départ "
                        "de la Place d'Armes à Namur, 2h30 de vélo.",
         expect_tools=["listMyClubs", "createClubSession"], check=chk_new_club_session),
    dict(id="K6-club-recurring", persona="coach", skill="koval-coach",
         prompt=TODAY + "Mets en place pour mon club une sortie course à pied récurrente 'Run du mardi' tous les "
                        "mardis à 19h, 1 h, rendez-vous au parc de la Citadelle.",
         expect_tools=["createRecurringSession"], check=chk_recurring),
    dict(id="K7-member-join", persona="athlete", skill="koval-athlete",
         prompt=TODAY + "Inscris-moi à la sortie de mon club du samedi 12 décembre (pas celle du dimanche).",
         expect_tools=["listClubSessions", "joinClubSession"], check=chk_join),
    dict(id="K5-member-club", persona="athlete", skill="koval-athlete",
         prompt=TODAY + "Quelles sont les sorties de mon club (Eval Cycling Club) la semaine prochaine ? "
                        "Si une séance structurée est rattachée à celle du samedi, résume-la-moi.",
         expect_tools=["listClubSessions"], check=chk_none),
]
