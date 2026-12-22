/**
 * "Rich" fixture layer, on top of the default one (fixtures.mjs), for screens the default data
 * leaves empty: coached athletes, plans in every status, clubs seen as a member and as a coach.
 *
 * Turned on with `--rich` or `POST /__mock/reset?rich=true`. The default fixture is left alone
 * because the smoke tests assert its counts.
 *
 * - `applyRich(state)` adds the data to a fixture state.
 * - `richRoute(...)` answers the coach endpoints from it (undefined = use the normal route).
 */
import { buildPmc, buildSessions, isoDate, isoDateTime, TRAININGS } from './fixtures.mjs';

const DAY_NAMES = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const trainingOf = (id) => TRAININGS.find((t) => t.id === id);

function scheduled(id, athleteId, offset, trainingId, status, extra = {}) {
  const t = trainingOf(trainingId);
  return {
    id,
    trainingId,
    athleteId,
    assignedBy: 'u-me',
    scheduledDate: isoDate(offset),
    status,
    sportType: t.sportType,
    trainingTitle: t.title,
    title: t.title,
    trainingType: t.trainingType,
    tss: t.estimatedTss,
    intensityFactor: t.estimatedIf,
    totalDurationSeconds: t.estimatedDurationSeconds,
    ...extra,
  };
}

// ---- Coached athletes ------------------------------------------------------------
const ATHLETES = [
  {
    // On track: a plan running, feedback left, one race close.
    user: { id: 'u-2', displayName: 'BraveFalcon-7', ftp: 285, weightKg: 71, lthr: 168 },
    groups: ['Triathlon squad'],
    seed: 11,
    schedule: [
      [-9, 't-sweet-spot', 'COMPLETED'],
      [-7, 't-run-tempo', 'COMPLETED'],
      [-5, 't-endurance', 'COMPLETED', { feeling: 4, rpe: 5, comment: 'Easy all the way.' }],
      [-2, 't-recovery', 'COMPLETED'],
      [
        -1,
        't-vo2',
        'COMPLETED',
        {
          feeling: 2,
          rpe: 9,
          comment: 'Legs were heavy from the start, I cut the last interval short.',
        },
      ],
      [0, 't-swim-css', 'PENDING'],
      [1, 't-run-tempo', 'PENDING'],
      [3, 't-endurance', 'PENDING'],
      [4, 't-recovery', 'PENDING'],
      [6, 't-vo2', 'PENDING'],
      [8, 't-sweet-spot', 'PENDING'],
    ],
  },
  {
    // Falling behind: missed and skipped workouts this week.
    user: { id: 'u-3', displayName: 'CalmHeron-12', ftp: 230, weightKg: 62, lthr: 172 },
    groups: ['Triathlon squad', 'Morning riders'],
    seed: 23,
    schedule: [
      [-8, 't-endurance', 'COMPLETED'],
      [-6, 't-vo2', 'MISSED'],
      [-2, 't-sweet-spot', 'MISSED'],
      [-1, 't-run-tempo', 'SKIPPED', { feeling: 2, comment: 'Sore throat, resting today.' }],
      [0, 't-recovery', 'PENDING'],
      [2, 't-swim-css', 'PENDING'],
      [3, 't-endurance', 'PENDING'],
    ],
  },
  {
    // Trains, but nothing is planned: the coach has work to do.
    user: { id: 'u-4', displayName: 'QuietLynx-3', ftp: 248, weightKg: 68 },
    groups: ['Morning riders'],
    seed: 37,
    schedule: [],
  },
  {
    // Just joined: no threshold, no session, no plan.
    user: { id: 'u-5', displayName: 'RapidWren-88', ftp: null, weightKg: null },
    groups: [],
    seed: 0,
    schedule: [],
  },
];

function athleteSessions(id, seed) {
  if (!seed) return [];
  const own = buildSessions(seed).map((s) => ({
    ...s,
    id: `${id}-${s.id}`,
    userId: id,
    fitFileId: s.fitFileId ? `fit-${id}-${s.id}` : null,
  }));
  // Three of the last sessions were planned: they carry an alignment rating.
  own.slice(0, 3).forEach((s, i) => {
    s.scheduledWorkoutId = `${id}-sw-${i}`;
    s.alignmentScore = {
      autoScore: [104, 86, 97][i],
      athleteScore: i === 1 ? 80 : null,
      athleteNote: i === 1 ? 'Cut the last interval short.' : null,
      coachScore: null,
    };
  });
  return own;
}

function athleteGoals(id) {
  if (id === 'u-2') {
    return [
      goal(id, 1, 'A', 'TRIATHLON', 'Ironman 70.3 Westfriesland', 60, 'Hoorn', '04:55:00'),
      goal(id, 2, 'B', 'RUNNING', '20 km de Bruxelles', 95, 'Brussels', '01:24:00'),
      goal(id, 3, 'C', 'CYCLING', 'Gran Fondo Namur', -30, 'Namur', null),
    ];
  }
  if (id === 'u-3') {
    return [
      {
        id: 'g-u-3-1',
        athleteId: id,
        sport: 'CYCLING',
        title: 'Ride 100 km without stopping',
        priority: 'B',
        targetDate: isoDate(45),
        date: isoDate(45),
        notes: 'First long ride since the injury.',
      },
    ];
  }
  return [];
}

function goal(athleteId, n, priority, sport, title, offset, location, targetTime) {
  const race = {
    id: `r-${athleteId}-${n}`,
    title,
    sport,
    location,
    scheduledDate: isoDate(offset),
  };
  return {
    id: `g-${athleteId}-${n}`,
    athleteId,
    sport,
    title,
    priority,
    raceId: race.id,
    race,
    targetTime,
    date: race.scheduledDate,
    createdAt: isoDate(-80),
  };
}

const weekStats = (weekNumber, label, targetTss, actualTss, done, total) => ({
  weekNumber,
  label,
  targetTss,
  actualTss,
  workoutsCompleted: done,
  workoutsTotal: total,
  adherencePercent: Math.min(100, Math.round((actualTss / targetTss) * 100)),
  adherenceRawPercent: Math.round((actualTss / targetTss) * 100),
});

function analyticsOf(plan, currentWeek, weeks) {
  const sum = (key) => weeks.reduce((n, w) => n + w[key], 0);
  const raw = Math.round((sum('actualTss') / Math.max(1, sum('targetTss'))) * 100);
  return {
    planId: plan.id,
    planTitle: plan.title,
    status: plan.status,
    currentWeek,
    totalWeeks: plan.durationWeeks,
    overallCompletionPercent: Math.floor((100 * sum('workoutsCompleted')) / sum('workoutsTotal')),
    overallAdherencePercent: Math.min(100, raw),
    overallAdherenceRawPercent: raw,
    totalTargetTss: sum('targetTss'),
    totalActualTss: sum('actualTss'),
    weeklyBreakdown: weeks,
  };
}

function progressFrom(plan, analytics, skipped = 0, missed = 0) {
  const total = analytics.weeklyBreakdown.reduce((n, w) => n + w.workoutsTotal, 0);
  const completed = analytics.weeklyBreakdown.reduce((n, w) => n + w.workoutsCompleted, 0);
  return {
    planId: plan.id,
    totalWorkouts: total,
    completedWorkouts: completed,
    skippedWorkouts: skipped,
    missedWorkouts: missed,
    pendingWorkouts: total - completed - skipped - missed,
    completionPercent: Math.floor((100 * completed) / total),
    currentWeek: analytics.currentWeek,
  };
}

function athletePlans(id) {
  if (id !== 'u-2') return [];
  const summary = (plan, currentWeek, weeks, skipped, missed) => {
    const analytics = analyticsOf(plan, currentWeek, weeks);
    return {
      planId: plan.id,
      planTitle: plan.title,
      status: plan.status,
      sportType: plan.sportType,
      durationWeeks: plan.durationWeeks,
      currentWeek,
      progress: progressFrom(plan, analytics, skipped, missed),
      analytics,
    };
  };
  return [
    summary(
      {
        id: 'p-u-2-a',
        title: '70.3 build',
        status: 'ACTIVE',
        sportType: 'BRICK',
        durationWeeks: 4,
      },
      2,
      [
        weekStats(1, 'Base', 380, 402, 5, 5),
        weekStats(2, 'Build', 420, 175, 2, 6),
        weekStats(3, 'Peak', 460, 0, 0, 6),
        weekStats(4, 'Recovery', 240, 0, 0, 4),
      ],
      0,
      0,
    ),
    summary(
      {
        id: 'p-u-2-b',
        title: 'Autumn base',
        status: 'COMPLETED',
        sportType: 'CYCLING',
        durationWeeks: 3,
      },
      3,
      [
        weekStats(1, null, 300, 280, 4, 4),
        weekStats(2, null, 330, 345, 4, 4),
        weekStats(3, null, 200, 120, 2, 3),
      ],
      1,
      0,
    ),
  ];
}

/** Day -> TSS of the workouts still to do after today. */
function plannedLoad(schedule) {
  const load = new Map();
  for (const [offset, trainingId, status] of schedule) {
    if (offset < 1 || status !== 'PENDING') continue;
    const date = isoDate(offset);
    load.set(date, (load.get(date) ?? 0) + trainingOf(trainingId).estimatedTss);
  }
  return load;
}

function buildAthletes(baseUser) {
  return ATHLETES.map(({ user, groups, seed, schedule }) => {
    const sessions = athleteSessions(user.id, seed);
    return {
      user: {
        ...baseUser,
        ftp: null,
        lthr: null,
        ...user,
        alias: user.displayName,
        role: 'ATHLETE',
        hasCoach: true,
        functionalThresholdPace: seed ? 262 : null,
        criticalSwimSpeed: seed ? 102 : null,
        customZoneReferenceValues: {},
        clubs: [],
        groups,
      },
      sessions,
      pmc: seed ? buildPmc(sessions, plannedLoad(schedule)) : [],
      schedule: schedule.map(([offset, trainingId, status, feedback], i) =>
        scheduled(`${user.id}-sw-${i}`, user.id, offset, trainingId, status, {
          ...(feedback ? { feedback } : {}),
          // Workouts done lead to the recorded session.
          ...(status === 'COMPLETED' && sessions[i] ? { sessionId: sessions[i].id } : {}),
        }),
      ),
      goals: athleteGoals(user.id),
      plans: athletePlans(user.id),
      context: {
        athleteSelf:
          user.id === 'u-2'
            ? {
                sections: {
                  Goals: 'Finish the 70.3 under five hours, then a half marathon in the spring.',
                  'Weekly availability':
                    'Eight hours a week. Never on Monday, long ride on Saturday.',
                },
                updatedAt: isoDateTime(-12, 20),
              }
            : null,
        coachContext: null,
      },
    };
  });
}

// ---- The user's own plans ----------------------------------------------------------
/** Plan weeks built from [offset from today, trainingId, scheduled workout id] rows. */
function planWeeks(startOffset, labels, targets, rows) {
  return labels.map((label, w) => ({
    weekNumber: w + 1,
    ...(label ? { label } : {}),
    targetTss: targets[w],
    days: rows
      .filter(([offset]) => Math.floor((offset - startOffset) / 7) === w)
      .map(([offset, trainingId, swId]) => ({
        dayOfWeek: DAY_NAMES[new Date(`${isoDate(offset)}T12:00:00`).getDay()],
        trainingIds: [trainingId],
        scheduledWorkoutIds: swId ? [swId] : [],
      })),
  }));
}

/** Days since this week's Monday (the mock's clock is pinned to a Wednesday). */
const sinceMonday = () => (new Date().getDay() + 6) % 7;

function addOwnPlans(state) {
  const start = -sinceMonday() - 7; // Monday of last week: today is in week 2 of 4.
  const inPlan = (weekNumber) => ({
    planId: 'p-active',
    planTitle: 'Winter FTP block',
    weekNumber,
  });
  const extra = [
    scheduled('sw-p1', 'u-me', -8, 't-run-tempo', 'COMPLETED', inPlan(1)),
    scheduled('sw-p2', 'u-me', -7, 't-sweet-spot', 'COMPLETED', inPlan(1)),
    scheduled('sw-p3', 'u-me', -5, 't-endurance', 'MISSED', inPlan(1)),
    scheduled('sw-p4', 'u-me', 7, 't-sweet-spot', 'PENDING', inPlan(3)),
    scheduled('sw-p5', 'u-me', 11, 't-endurance', 'PENDING', inPlan(3)),
    scheduled('sw-p6', 'u-me', 14, 't-recovery', 'PENDING', inPlan(4)),
    scheduled('sw-p7', 'u-me', 17, 't-endurance', 'PENDING', inPlan(4)),
  ];
  const weekOfDefault = { 'sw-0': 1, 'sw-2': 2, 'sw-3': 2, 'sw-5': 2, 'sw-6': 2, 'sw-8': 3 };
  state.schedule = [
    ...state.schedule.map((sw) =>
      weekOfDefault[sw.id] ? { ...sw, ...inPlan(weekOfDefault[sw.id]) } : sw,
    ),
    ...extra,
  ];

  const active = {
    id: 'p-active',
    title: 'Winter FTP block',
    description: 'Raise threshold before the spring races: two hard days, one long ride.',
    sportType: 'CYCLING',
    createdBy: 'u-me',
    startDate: isoDate(start),
    durationWeeks: 4,
    status: 'ACTIVE',
    athleteIds: ['u-me'],
    goalRaceId: 'g-2',
    createdAt: isoDate(-15),
    activatedAt: isoDate(-10),
    weeks: planWeeks(
      start,
      ['Base', 'Build', 'Peak', 'Recovery'],
      [340, 345, 360, 140],
      [
        [-8, 't-run-tempo', 'sw-p1'],
        [-7, 't-sweet-spot', 'sw-p2'],
        [-5, 't-endurance', 'sw-p3'],
        [-3, 't-vo2', 'sw-0'],
        [-1, 't-run-tempo', 'sw-2'],
        [0, 't-sweet-spot', 'sw-3'],
        [2, 't-endurance', 'sw-5'],
        [4, 't-vo2', 'sw-6'],
        [7, 't-sweet-spot', 'sw-p4'],
        [9, 't-run-tempo', 'sw-8'],
        [11, 't-endurance', 'sw-p5'],
        [14, 't-recovery', 'sw-p6'],
        [17, 't-endurance', 'sw-p7'],
      ],
    ),
  };
  const paused = {
    id: 'p-paused',
    title: 'Half marathon in 6 weeks',
    description: 'Paused after a cold.',
    sportType: 'RUNNING',
    createdBy: 'u-me',
    startDate: isoDate(start - 21),
    durationWeeks: 6,
    status: 'PAUSED',
    athleteIds: ['u-me'],
    createdAt: isoDate(-34),
    activatedAt: isoDate(start - 21),
    weeks: planWeeks(
      start - 21,
      ['Base', null, 'Build', null, 'Peak', 'Taper'],
      [120, 130, 150, 160, 170, 90],
      [0, 1, 2, 3, 4, 5].flatMap((w) => [
        [start - 21 + w * 7 + 1, 't-run-tempo'],
        [start - 21 + w * 7 + 5, 't-run-tempo'],
      ]),
    ),
  };
  const done = {
    id: 'p-done',
    title: 'Autumn base',
    description: 'Easy volume after the season.',
    sportType: 'CYCLING',
    createdBy: 'u-me',
    startDate: isoDate(start - 63),
    durationWeeks: 3,
    status: 'COMPLETED',
    athleteIds: ['u-me'],
    createdAt: isoDate(-75),
    activatedAt: isoDate(start - 63),
    weeks: planWeeks(
      start - 63,
      [null, null, null],
      [240, 240, 150],
      [0, 1, 2].flatMap((w) => [
        [start - 63 + w * 7 + 1, 't-sweet-spot'],
        [start - 63 + w * 7 + 5, 't-endurance'],
      ]),
    ),
  };
  state.plans.push(active, paused, done);

  state.planStats = {
    'p-active': analyticsOf(active, 2, [
      weekStats(1, 'Base', 340, 242, 3, 4),
      weekStats(2, 'Build', 345, 0, 0, 4),
      weekStats(3, 'Peak', 360, 0, 0, 3),
      weekStats(4, 'Recovery', 140, 0, 0, 2),
    ]),
    'p-paused': analyticsOf(paused, 5, [
      weekStats(1, 'Base', 120, 131, 2, 2),
      weekStats(2, null, 130, 118, 2, 2),
      weekStats(3, 'Build', 150, 66, 1, 2),
      weekStats(4, null, 160, 0, 0, 2),
      weekStats(5, 'Peak', 170, 0, 0, 2),
      weekStats(6, 'Taper', 90, 0, 0, 2),
    ]),
    'p-done': analyticsOf(done, 3, [
      weekStats(1, null, 240, 255, 2, 2),
      weekStats(2, null, 240, 228, 2, 2),
      weekStats(3, null, 150, 96, 1, 2),
    ]),
  };
  state.planSkips = { 'p-active': [0, 1], 'p-paused': [0, 1], 'p-done': [1, 0] };
}

// ---- Clubs ------------------------------------------------------------------------
const MEMBER_CLUB = 'c-5';
const COACH_CLUB = 'c-6';

function addClubs(state) {
  const club = (id, name, description, location, memberCount, role) => ({
    id,
    name,
    description,
    location,
    visibility: id === COACH_CLUB ? 'PRIVATE' : 'PUBLIC',
    memberCount,
    ownerId: 'u-4',
    currentMembershipStatus: 'ACTIVE',
    currentMemberRole: role,
    membershipStatus: `ACTIVE_${role}`,
    createdAt: '2025-09-01T10:00:00Z',
  });
  state.clubs.push(
    club(
      MEMBER_CLUB,
      'Leuven Triathlon',
      'Swim, bike and run together, from first sprint to Ironman.',
      'Leuven',
      86,
      'MEMBER',
    ),
    club(COACH_CLUB, 'Antwerp Track Club', 'Track sessions on Tuesday.', 'Antwerp', 34, 'COACH'),
  );
  state.user.clubs = state.clubs.map((c) => c.id);
}

/** Sessions of the clubs added here; undefined for the other clubs. */
export function richClubSessions(clubId, dayOffset) {
  const base = { clubId, createdBy: 'u-4', createdAt: dayOffset(-10), durationMinutes: 60 };
  if (clubId === MEMBER_CLUB) {
    return [
      {
        ...base,
        id: 'cs-m1',
        title: 'Open water swim',
        sport: 'SWIMMING',
        scheduledAt: dayOffset(1, 7),
        location: 'Hofstade lake',
        participantIds: ['u-2', 'u-4', 'u-5'],
        maxParticipants: 20,
      },
      {
        ...base,
        id: 'cs-m2',
        title: 'Brick: 40 km ride and 5 km run',
        sport: 'BRICK',
        scheduledAt: dayOffset(3, 9),
        durationMinutes: 135,
        location: 'Sportoase Leuven',
        participantIds: ['u-me', 'u-3', 'u-4'],
      },
      {
        ...base,
        id: 'cs-m3',
        title: 'Easy run',
        sport: 'RUNNING',
        scheduledAt: dayOffset(-2, 18),
        participantIds: ['u-3'],
      },
    ];
  }
  if (clubId === COACH_CLUB) {
    return [
      {
        ...base,
        id: 'cs-k1',
        createdBy: 'u-me',
        title: 'Track 10 x 400 m',
        sport: 'RUNNING',
        scheduledAt: dayOffset(-1, 19),
        location: 'Track Berchem',
        participantIds: ['u-2', 'u-3', 'u-5'],
      },
      {
        ...base,
        id: 'cs-k2',
        createdBy: 'u-me',
        title: 'Hill repeats',
        sport: 'RUNNING',
        scheduledAt: dayOffset(2, 18),
        location: 'Schelde bridge',
        participantIds: ['u-3'],
        maxParticipants: 15,
      },
    ];
  }
  return undefined;
}

const clubMembersOf = (clubId) => [
  { membershipId: 'mr-1', userId: 'u-4', displayName: 'QuietLynx-3', role: 'OWNER' },
  {
    membershipId: 'mr-2',
    userId: 'u-me',
    displayName: 'SwiftOtter-42',
    role: clubId === COACH_CLUB ? 'COACH' : 'MEMBER',
  },
  { membershipId: 'mr-3', userId: 'u-2', displayName: 'BraveFalcon-7', role: 'MEMBER' },
  { membershipId: 'mr-4', userId: 'u-3', displayName: 'CalmHeron-12', role: 'ADMIN' },
  { membershipId: 'mr-5', userId: 'u-5', displayName: 'RapidWren-88', role: 'MEMBER' },
];

// ---- Notifications ------------------------------------------------------------------
/** Titles, bodies and data exactly as the backend writes them (English). */
function addNotifications(state) {
  const n = (id, type, title, body, day, hour, data = {}, read = false) => ({
    id,
    userId: 'u-me',
    type,
    title,
    body,
    data: { type, ...data },
    read,
    createdAt: isoDateTime(day, hour),
  });
  state.notifications = [
    n(
      'n-w',
      'WORKOUT_REMINDER',
      'Workout Reminder',
      "You have 1 workout scheduled for today. Let's go!",
      0,
      7,
    ),
    n(
      'n-f',
      'WORKOUT_FEEDBACK',
      'Workout feedback',
      'BraveFalcon-7 left feedback on "VO2max 5x4min"',
      -1,
      21,
      {
        athleteId: 'u-2',
        scheduledWorkoutId: 'u-2-sw-4',
      },
    ),
    n(
      'n-c',
      'WORKOUT_COMPLETED',
      'Workout Completed',
      'BraveFalcon-7 completed "VO2max 5x4min"',
      -1,
      20,
      {
        athleteId: 'u-2',
        trainingId: 't-vo2',
      },
    ),
    n(
      'n-p',
      'WAITING_LIST_PROMOTED',
      "You're In!",
      'Leuven Triathlon — A spot opened in "Brick: 40 km ride and 5 km run". You\'ve been automatically added.',
      -1,
      12,
      {
        clubId: MEMBER_CLUB,
        sessionId: 'cs-m2',
      },
    ),
    n(
      'n-s',
      'SESSION_IMPORTED',
      'Session imported 🏁',
      'Morning ride',
      -2,
      11,
      { sessionId: state.sessions[0].id },
      true,
    ),
    n(
      'n-x',
      'SESSION_CANCELLED',
      'Session cancelled',
      'Brussels Riders — "Pool technique" was cancelled: Pool closed for maintenance.',
      -4,
      9,
      { clubId: 'c-1', sessionId: 'cs-5' },
      true,
    ),
  ];
}

/** Adds the rich data to a (non-empty) fixture state. */
export function applyRich(state) {
  state.rich = true;
  addOwnPlans(state);
  addClubs(state);
  addNotifications(state);
  if (state.user.role === 'ATHLETE') {
    state.user.hasCoach = true;
    // The coach planned the two hard workouts of the week, with a word for the first one.
    for (const sw of state.schedule) {
      if (!['sw-3', 'sw-6'].includes(sw.id)) continue;
      sw.assignedBy = 'u-coach';
      if (sw.id === 'sw-3') sw.notes = 'Stay seated on the last interval and keep the cadence up.';
    }
  }
  state.coached = buildAthletes(state.user);
  state.athletes = state.coached.map((a) => a.user);
  state.groups = ['Triathlon squad', 'Morning riders'].map((name, i) => ({
    id: `gr-${i + 1}`,
    name,
    coachId: 'u-me',
    athleteIds: state.athletes.filter((a) => a.groups.includes(name)).map((a) => a.id),
    maxAthletes: 20,
    createdAt: isoDateTime(-60, 10),
  }));
  // The backend gives an athlete the groups they train in, a coach the ones they own.
  if (state.user.role === 'ATHLETE') {
    state.groups = [{ ...state.groups[0], id: 'gr-9', coachId: 'u-coach', athleteIds: ['u-me'] }];
  }
  state.coachNotes = [
    {
      id: 'note-r1',
      coachId: 'u-me',
      athleteId: 'u-2',
      sessionId: null,
      body: 'Called after the VO2 session: tired from work. Keep Thursday easy if the legs stay heavy.',
      provenance: { source: 'WEB' },
      createdAt: isoDateTime(-1, 21),
      updatedAt: isoDateTime(-1, 21),
    },
  ];
  state.inviteCodes = [
    {
      id: 'inv-1',
      code: 'TRISQUAD',
      coachId: 'u-me',
      groupIds: ['gr-1'],
      maxUses: 20,
      currentUses: 2,
      active: true,
      createdAt: isoDateTime(-30, 10),
    },
  ];
  return state;
}

/** The coached athlete whose session a `/api/sessions/<id>...` path names, if any. */
export function athleteOfSession(state, pathname) {
  const id = pathname.match(/^\/api\/sessions\/([^/]+)/)?.[1];
  return state.coached?.find((a) => id?.startsWith(`${a.user.id}-`)) ?? null;
}

// ---- Routes --------------------------------------------------------------------------
const within = (date, from, to) => (!from || date >= from) && (!to || date <= to);

/** Same rules as the backend's CoachComplianceService. */
function complianceOf({ user, schedule }, weekStart, weekEnd) {
  const today = isoDate(0);
  const week = schedule.filter((s) => within(s.scheduledDate, weekStart, weekEnd));
  const count = (status) => week.filter((s) => s.status === status);
  const done = count('COMPLETED');
  const sum = (list, key) => list.reduce((n, s) => n + (s[key] ?? 0), 0);
  const due = week.filter((s) => s.status !== 'PENDING' || s.scheduledDate < today).length;
  return {
    athleteId: user.id,
    displayName: user.displayName,
    profilePicture: null,
    planned: week.length,
    plannedDurationSeconds: sum(week, 'totalDurationSeconds'),
    plannedTss: sum(week, 'tss'),
    completed: done.length,
    completedDurationSeconds: sum(done, 'totalDurationSeconds'),
    completedTss: sum(done, 'tss'),
    skipped: count('SKIPPED').length,
    missed: count('MISSED').length,
    pending: count('PENDING').length,
    due,
    compliancePercent: due ? Math.round((100 * done.length) / due) : null,
  };
}

function alignmentHistory(athlete) {
  return athlete.sessions
    .filter((s) => s.alignmentScore)
    .map((s) => ({
      sessionId: s.id,
      date: String(s.completedAt).slice(0, 10),
      title: s.title,
      sportType: s.sportType,
      ...s.alignmentScore,
      effectiveScore: s.alignmentScore.athleteScore ?? s.alignmentScore.autoScore,
    }))
    .reverse();
}

/** Reads of one athlete, by path segment after `/api/coach/athletes/:id/`. */
const ATHLETE_READS = {
  sessions: (a, q) => {
    const limit = Number(q.get('limit') ?? 50);
    const page = Number(q.get('page') ?? 0);
    return a.sessions.slice(page * limit, (page + 1) * limit);
  },
  // Like the backend, the forecast comes only when asked for.
  pmc: (a, q) => {
    const forecast = Number(q.get('forecastDays') ?? 0);
    const real = a.pmc.filter((p) => !p.predicted && within(p.date, q.get('from'), q.get('to')));
    return [...real, ...a.pmc.filter((p) => p.predicted).slice(0, forecast)];
  },
  goals: (a) => a.goals,
  volume: (a, q, { volume }) => volume(q.get('groupBy') ?? 'week', a.sessions),
  context: (a) => a.context,
};

const reply = (value) => value ?? null;

export function richRoute(state, method, pathname, { query, body }, helpers) {
  const athlete = (id) => state.coached.find((a) => a.user.id === id);
  const is = (m, pattern) => (m === method ? pathname.match(pattern) : null);
  let m;

  if (is('GET', /^\/api\/plans\/active$/)) {
    const plan = state.plans.find((p) => p.status === 'ACTIVE' && state.planStats[p.id]);
    if (!plan) return null;
    const stats = state.planStats[plan.id];
    const week = stats.weeklyBreakdown[stats.currentWeek - 1];
    return {
      planId: plan.id,
      title: plan.title,
      status: plan.status,
      currentWeek: stats.currentWeek,
      totalWeeks: plan.durationWeeks,
      weekLabel: week.label,
      completionPercent: stats.overallCompletionPercent,
      weekWorkoutsRemaining: week.workoutsTotal - week.workoutsCompleted,
      weekTargetTss: week.targetTss,
      weekActualTss: week.actualTss,
    };
  }
  if ((m = is('GET', /^\/api\/plans\/([^/]+)\/(progress|analytics)$/)) && state.planStats[m[1]]) {
    const plan = state.plans.find((p) => p.id === m[1]);
    const stats = { ...state.planStats[m[1]], status: plan?.status };
    return m[2] === 'analytics'
      ? stats
      : progressFrom(plan ?? { id: m[1] }, stats, ...state.planSkips[m[1]]);
  }
  if ((m = is('GET', /^\/api\/clubs\/(c-5|c-6)\/members$/))) return clubMembersOf(m[1]);
  if (is('GET', /^\/api\/clubs\/(c-5|c-6)\/(members\/pending|groups)$/)) return [];

  if ((m = is('GET', /^\/api\/coach\/athletes\/([^/]+)\/(\w+)$/)) && ATHLETE_READS[m[2]]) {
    const a = athlete(m[1]);
    return a ? reply(ATHLETE_READS[m[2]](a, query, helpers)) : [];
  }
  if (is('GET', /^\/api\/coach\/athletes\/groups$/)) return state.groups;
  if ((m = is('DELETE', /^\/api\/groups\/([^/]+)\/leave$/))) {
    state.groups = state.groups.filter((g) => g.id !== m[1]);
    return {};
  }
  if ((m = is('PUT', /^\/api\/coach\/athletes\/([^/]+)\/context$/))) {
    const a = athlete(m[1]);
    a.context.coachContext = { sections: body?.sections, updatedAt: new Date().toISOString() };
    return a.context.coachContext;
  }
  if ((m = is('GET', /^\/api\/coach\/athlete\/([^/]+)\/plans$/))) return athlete(m[1])?.plans ?? [];
  if ((m = is('GET', /^\/api\/coach\/schedule\/([^/]+)$/))) {
    return (athlete(m[1])?.schedule ?? []).filter((s) =>
      within(s.scheduledDate, query.get('start'), query.get('end')),
    );
  }
  if (is('GET', /^\/api\/coach\/compliance$/)) {
    const weekStart = query.get('weekStart') ?? isoDate(-sinceMonday());
    const end = new Date(`${weekStart}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 6);
    const weekEnd = end.toISOString().slice(0, 10);
    return {
      weekStart,
      weekEnd,
      athletes: state.coached.map((a) => complianceOf(a, weekStart, weekEnd)),
    };
  }
  if (is('GET', /^\/api\/coach\/invite-codes$/)) return state.inviteCodes;
  if (is('POST', /^\/api\/coach\/assign(-group)?$/)) {
    const group = state.groups.find((g) => g.id === body?.groupId);
    const created = (body?.athleteIds ?? group?.athleteIds ?? []).flatMap((id) => {
      const a = athlete(id);
      if (!a) return [];
      const sw = scheduled(
        `${id}-new-${a.schedule.length}`,
        id,
        0,
        trainingOf(body.trainingId) ? body.trainingId : 't-endurance',
        'PENDING',
        { scheduledDate: body.scheduledDate, notes: body.notes },
      );
      a.schedule.push(sw);
      return [sw];
    });
    return created.length ? created : undefined;
  }
  // An athlete's workout, opened by the coach: complete, skip, move, remove, give feedback.
  if ((m = pathname.match(/^\/api\/(?:coach\/)?(?:schedule|assign)\/([^/]+?)(?:\/(\w+))?$/))) {
    const a = state.coached.find((x) => x.schedule.some((s) => s.id === m[1]));
    if (!a) return undefined;
    const sw = a.schedule.find((s) => s.id === m[1]);
    if (method === 'DELETE') {
      a.schedule = a.schedule.filter((s) => s !== sw);
      return null;
    }
    if (m[2] === 'complete') sw.status = 'COMPLETED';
    else if (m[2] === 'skip') sw.status = 'SKIPPED';
    else if (m[2] === 'unskip') sw.status = 'PENDING';
    else if (m[2] === 'reschedule')
      Object.assign(sw, { scheduledDate: body.scheduledDate ?? body.newDate, status: 'PENDING' });
    else return undefined;
    return sw;
  }
  if (is('GET', /^\/api\/sessions\/alignment\/history$/)) {
    const a = athlete(query.get('athleteId'));
    return a ? alignmentHistory(a) : undefined;
  }
  return undefined;
}
