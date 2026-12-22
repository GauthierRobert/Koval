/**
 * Deterministic fixture data for the mock API. Dates are relative to "today"
 * so the dashboard, calendar and PMC always have something current to show.
 */
import { activitySummary } from './fit.mjs';

const DAY = 86400e3;

export function isoDate(offsetDays) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return new Date(d.getTime() + offsetDays * DAY).toISOString().slice(0, 10);
}
export function isoDateTime(offsetDays, hour = 7) {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  return new Date(d.getTime() + offsetDays * DAY).toISOString();
}

// Small deterministic PRNG so fixtures are stable between runs.
function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export const TRAININGS = [
  {
    id: 't-sweet-spot',
    title: 'Sweet spot 3x12',
    description: 'Classic sweet spot builder to raise FTP.',
    sportType: 'CYCLING',
    trainingType: 'SWEET_SPOT',
    // What the builder computes for these blocks.
    estimatedTss: 66,
    estimatedIf: 0.75,
    estimatedDurationSeconds: 4200,
    tags: ['ftp', 'base'],
    favorite: true,
    visibility: 'PRIVATE',
    blocks: [
      {
        type: 'WARMUP',
        durationSeconds: 720,
        intensityStart: 45,
        intensityEnd: 70,
        label: 'Warm up',
      },
      {
        type: 'INTERVAL',
        label: 'Sweet spot',
        repetitions: 3,
        restDurationSeconds: 300,
        restIntensity: 55,
        elements: [{ type: 'INTERVAL', durationSeconds: 720, intensityTarget: 90, label: 'SST' }],
      },
      {
        type: 'COOLDOWN',
        durationSeconds: 720,
        intensityStart: 65,
        intensityEnd: 45,
        label: 'Cool down',
      },
    ],
  },
  {
    id: 't-vo2',
    title: 'VO2max 5x4min',
    description: 'Hard aerobic capacity intervals.',
    sportType: 'CYCLING',
    trainingType: 'VO2MAX',
    estimatedTss: 85,
    estimatedIf: 0.9,
    estimatedDurationSeconds: 3900,
    tags: ['vo2'],
    visibility: 'PRIVATE',
    blocks: [
      {
        type: 'WARMUP',
        durationSeconds: 900,
        intensityStart: 45,
        intensityEnd: 75,
        label: 'Warm up',
      },
      {
        type: 'INTERVAL',
        label: 'VO2',
        repetitions: 5,
        restDurationSeconds: 240,
        restIntensity: 50,
        elements: [{ type: 'INTERVAL', durationSeconds: 240, intensityTarget: 118, label: 'VO2' }],
      },
      { type: 'COOLDOWN', durationSeconds: 840, intensityTarget: 50, label: 'Cool down' },
    ],
  },
  {
    id: 't-endurance',
    title: 'Endurance 2h Z2',
    description: 'Long steady aerobic ride.',
    sportType: 'CYCLING',
    trainingType: 'ENDURANCE',
    estimatedTss: 110,
    estimatedIf: 0.68,
    estimatedDurationSeconds: 7200,
    tags: ['base'],
    visibility: 'PRIVATE',
    blocks: [{ type: 'STEADY', durationSeconds: 7200, intensityTarget: 68, label: 'Zone 2' }],
  },
  {
    id: 't-run-tempo',
    title: 'Tempo run 3x10min',
    description: 'Threshold-ish running.',
    sportType: 'RUNNING',
    trainingType: 'THRESHOLD',
    estimatedTss: 72,
    estimatedDurationSeconds: 3600,
    tags: ['run'],
    visibility: 'PRIVATE',
    blocks: [
      { type: 'WARMUP', durationSeconds: 900, intensityTarget: 70, label: 'Easy jog' },
      {
        type: 'INTERVAL',
        label: 'Tempo',
        repetitions: 3,
        restDurationSeconds: 120,
        restIntensity: 60,
        elements: [{ type: 'INTERVAL', durationSeconds: 600, intensityTarget: 95, label: 'Tempo' }],
      },
      { type: 'COOLDOWN', durationSeconds: 660, intensityTarget: 65, label: 'Cool down' },
    ],
  },
  {
    id: 't-swim-css',
    title: 'CSS swim 10x100',
    description: 'Critical swim speed set.',
    sportType: 'SWIMMING',
    trainingType: 'THRESHOLD',
    estimatedTss: 55,
    estimatedDurationSeconds: 3000,
    estimatedDistance: 2800,
    visibility: 'PRIVATE',
    blocks: [
      {
        type: 'WARMUP',
        distanceMeters: 400,
        intensityTarget: 70,
        label: 'Warm up',
        strokeType: 'FREESTYLE',
      },
      {
        type: 'INTERVAL',
        label: 'CSS',
        repetitions: 10,
        restDurationSeconds: 15,
        restIntensity: 0,
        elements: [
          {
            type: 'INTERVAL',
            distanceMeters: 100,
            intensityTarget: 100,
            label: '100 @ CSS',
            strokeType: 'FREESTYLE',
          },
        ],
      },
      {
        type: 'COOLDOWN',
        distanceMeters: 200,
        intensityTarget: 60,
        label: 'Easy',
        strokeType: 'CHOICE',
      },
    ],
  },
  {
    id: 't-recovery',
    title: 'Recovery spin',
    description: 'Very easy spin to flush the legs.',
    sportType: 'CYCLING',
    trainingType: 'RECOVERY',
    estimatedTss: 25,
    estimatedDurationSeconds: 2700,
    visibility: 'PRIVATE',
    blocks: [{ type: 'STEADY', durationSeconds: 2700, intensityTarget: 50, label: 'Easy' }],
  },
];

export function buildSessions(seed = 7) {
  const rand = rng(seed);
  const sessions = [];
  const kinds = [
    { title: 'Morning ride', sportType: 'CYCLING', dur: 5400 },
    { title: 'Easy run', sportType: 'RUNNING', dur: 2700 },
    { title: 'Pool swim', sportType: 'SWIMMING', dur: 2400 },
    { title: 'Sweet spot 3x12', sportType: 'CYCLING', dur: 4200 },
  ];
  for (let d = -1; d > -60; d -= 1) {
    if (rand() < 0.35) continue;
    const k = kinds[Math.floor(rand() * kinds.length)];
    const dur = Math.round(k.dur * (0.8 + rand() * 0.5));
    const moving = Math.round(dur * 0.95);
    const isRide = k.sportType === 'CYCLING';
    const tss = Math.round((dur / 3600) * (45 + rand() * 40));
    // Every activity is a little harder or easier than the last, at a heart rate of its own.
    const level = isRide ? 0.9 + rand() * 0.1 : 0.97;
    const effort = { level, hrShift: Math.round(rand() * 12 - 10) };
    const hour = 7 + Math.floor(rand() * 10);
    if (isRide) rand(); // keeps the draws below, and so the other fixtures, as they were
    const recorded = k.sportType !== 'SWIMMING';
    sessions.push({
      id: `s${-d}`,
      title: k.title,
      sportType: k.sportType,
      totalDurationSeconds: dur,
      movingTimeSeconds: moving,
      avgPower: 0,
      avgHR: 132 + effort.hrShift,
      avgCadence: 0,
      avgSpeed: 0.9,
      totalDistance: Math.round(moving * 0.9),
      completedAt: isoDateTime(d, hour),
      tss,
      intensityFactor: null,
      normalizedPower: null,
      rpe: rand() < 0.5 ? Math.ceil(rand() * 10) : null,
      stravaActivityId: rand() < 0.7 ? String(1000 + -d) : null,
      blockSummaries: [],
      // Rides and runs carry a stored FIT (synthesised by the mock's /fit route), and the figures
      // the backend would have read from that same file.
      fitFileId: recorded ? `fit-s${-d}` : null,
      effort,
      ...(recorded &&
        activitySummary({
          sport: k.sportType,
          durationSec: dur,
          movingSec: moving,
          effort,
          ftp: 265,
        })),
    });
  }
  return sessions;
}

/** `planned` (day -> TSS) replaces the default forecast of an hour every other day. */
export function buildPmc(sessions, planned = null) {
  const byDay = new Map();
  for (const s of sessions) {
    const day = String(s.completedAt).slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + (s.tss ?? 0));
  }
  const points = [];
  let ctl = 45;
  let atl = 50;
  for (let d = -90; d <= (planned ? 120 : 14); d += 1) {
    const date = isoDate(d);
    const forecast = planned ? (planned.get(date) ?? 0) : d % 2 ? 60 : 0;
    const tss = d <= 0 ? (byDay.get(date) ?? 0) : forecast;
    ctl += (tss - ctl) / 42;
    atl += (tss - atl) / 7;
    points.push({
      date,
      ctl: +ctl.toFixed(1),
      atl: +atl.toFixed(1),
      tsb: +(ctl - atl).toFixed(1),
      dailyTss: tss,
      predicted: d > 0,
    });
  }
  return points;
}

function buildSchedule(user) {
  const plan = [
    [-3, 't-vo2', 'COMPLETED'],
    [-2, 't-recovery', 'SKIPPED'],
    [-1, 't-run-tempo', 'PENDING'],
    [0, 't-sweet-spot', 'PENDING'],
    [1, 't-swim-css', 'PENDING'],
    [2, 't-endurance', 'PENDING'],
    [4, 't-vo2', 'PENDING'],
    [6, 't-endurance', 'PENDING'],
    [9, 't-run-tempo', 'PENDING'],
  ];
  return plan.map(([offset, trainingId, status], i) => {
    const t = TRAININGS.find((x) => x.id === trainingId);
    return {
      id: `sw-${i}`,
      trainingId,
      athleteId: user.id,
      assignedBy: user.id,
      scheduledDate: isoDate(offset),
      status,
      sportType: t.sportType,
      trainingTitle: t.title,
      title: t.title,
      trainingType: t.trainingType,
      tss: t.estimatedTss,
      intensityFactor: t.estimatedIf,
      totalDurationSeconds: t.estimatedDurationSeconds,
    };
  });
}

export function buildFixtures({ empty = false, role = 'COACH' } = {}) {
  const user = {
    id: 'u-me',
    alias: 'SwiftOtter-42',
    displayName: 'Alex Rider',
    role,
    hasCoach: false,
    ftp: 265,
    weightKg: 70,
    functionalThresholdPace: 250,
    criticalSwimSpeed: 95,
    customZoneReferenceValues: empty ? {} : { 'z-cp': 250 },
    ctl: 62,
    atl: 70,
    tsb: -8,
    needsOnboarding: false,
    needsCguAcceptance: false,
    cguAcceptedAt: '2026-01-01T00:00:00Z',
    clubs: empty ? [] : ['c-1'],
    groups: [],
    linkedAccounts: {
      strava: !empty,
      google: true,
      garmin: false,
      polar: false,
      suunto: false,
      coros: false,
      wahoo: false,
      zwift: false,
      nolioWrite: false,
    },
    authProvider: 'GOOGLE',
  };

  if (empty) {
    return {
      user,
      trainings: [],
      received: [],
      sessions: [],
      pmc: [],
      schedule: [],
      clubs: [],
      publicClubs: [],
      goals: [],
      races: [],
      plans: [],
      zones: [],
      groups: [],
      notifications: [],
      oauthClients: [],
      athletes: [],
      clubMembers: [],
      powerCurve: {},
    };
  }

  const sessions = buildSessions();
  return {
    user,
    trainings: structuredClone(TRAININGS).map((t) => ({ createdBy: 'u-me', ...t })),
    received: [],
    sessions,
    pmc: buildPmc(sessions),
    schedule: buildSchedule(user),
    clubs: [
      {
        id: 'c-1',
        name: 'Brussels Riders',
        description: 'Weekend group rides and Tuesday intervals.',
        location: 'Brussels',
        visibility: 'PUBLIC',
        memberCount: 24,
        ownerId: 'u-me',
        currentMembershipStatus: 'ACTIVE',
        currentMemberRole: 'OWNER',
        membershipStatus: 'ACTIVE_OWNER',
        createdAt: '2026-02-01T10:00:00Z',
      },
    ],
    publicClubs: [
      {
        id: 'c-2',
        name: 'Liège Tri Club',
        description: 'Triathlon club with pool access.',
        location: 'Liège',
        visibility: 'PUBLIC',
        memberCount: 51,
      },
      {
        id: 'c-3',
        name: 'Ghent Gravel Collective',
        description: 'Sunday gravel loops, all paces welcome. Coffee stop guaranteed.',
        location: 'Ghent',
        visibility: 'PUBLIC',
        memberCount: 138,
      },
      {
        id: 'c-4',
        name: 'Namur Running Crew',
        description: 'Track Thursdays and long runs along the Meuse.',
        location: 'Namur',
        visibility: 'PUBLIC',
        memberCount: 9,
      },
    ],
    goals: [
      {
        id: 'g-1',
        athleteId: 'u-me',
        sport: 'TRIATHLON',
        title: 'Ironman 70.3 Westfriesland',
        priority: 'A',
        raceId: 'r-1',
        targetTime: '04:45:00',
        race: {
          id: 'r-1',
          title: 'Ironman 70.3 Westfriesland',
          sport: 'TRIATHLON',
          location: 'Hoorn',
          country: 'Netherlands',
          scheduledDate: isoDate(60),
        },
        createdAt: isoDate(-90),
      },
      {
        id: 'g-2',
        athleteId: 'u-me',
        sport: 'CYCLING',
        title: 'Liège–Bastogne–Liège Challenge',
        priority: 'B',
        raceId: 'r-2',
        distance: '175 km',
        race: {
          id: 'r-2',
          title: 'Liège–Bastogne–Liège Challenge',
          sport: 'CYCLING',
          location: 'Liège',
          scheduledDate: isoDate(12),
        },
      },
      {
        id: 'g-3',
        athleteId: 'u-me',
        sport: 'RUNNING',
        title: '20 km de Bruxelles',
        priority: 'C',
        raceId: 'r-3',
        targetTime: '01:28:00',
        race: {
          id: 'r-3',
          title: '20 km de Bruxelles',
          sport: 'RUNNING',
          location: 'Brussels',
          scheduledDate: isoDate(95),
        },
      },
      {
        id: 'g-4',
        athleteId: 'u-me',
        sport: 'SWIMMING',
        title: 'Open water 3.8 km',
        priority: 'C',
        location: 'Lac de Virelles',
      },
      {
        id: 'g-5',
        athleteId: 'u-me',
        sport: 'TRIATHLON',
        title: 'Olympic triathlon Namur',
        priority: 'B',
        raceId: 'r-5',
        targetTime: '02:25:00',
        linkedSessionId: 's1',
        race: {
          id: 'r-5',
          title: 'Olympic triathlon Namur',
          sport: 'TRIATHLON',
          location: 'Namur',
          scheduledDate: isoDate(-1),
        },
      },
    ],
    races: [
      {
        id: 'r-1',
        title: 'Ironman 70.3 Westfriesland',
        sport: 'TRIATHLON',
        location: 'Hoorn',
        latitude: 52.6425,
        longitude: 5.0597,
        country: 'Netherlands',
        scheduledDate: isoDate(60),
        distanceCategory: 'TRI_HALF',
        distance: '1.9 / 90 / 21.1 km',
        swimDistanceM: 1900,
        bikeDistanceM: 90000,
        runDistanceM: 21100,
        elevationGainM: 180,
        hasSwimGpx: true,
        hasBikeGpx: true,
        verified: true,
        description:
          'Flat and fast half distance along the IJsselmeer dikes. Expect wind on the bike.',
        website: 'https://www.ironman.com',
        createdBy: 'u-other',
      },
      {
        id: 'r-2',
        title: 'Liège–Bastogne–Liège Challenge',
        sport: 'CYCLING',
        location: 'Liège',
        latitude: 50.6326,
        longitude: 5.5797,
        country: 'Belgium',
        scheduledDate: isoDate(12),
        distanceCategory: 'BIKE_GRAN_FONDO',
        distance: '175 km',
        bikeDistanceM: 175000,
        elevationGainM: 3200,
        hasBikeGpx: true,
        verified: true,
        createdBy: 'u-other',
      },
      {
        id: 'r-3',
        title: '20 km de Bruxelles',
        sport: 'RUNNING',
        location: 'Brussels',
        latitude: 50.8503,
        longitude: 4.3517,
        country: 'Belgium',
        scheduledDate: isoDate(95),
        distanceCategory: 'RUN_HALF_MARATHON',
        distance: '20 km',
        runDistanceM: 20000,
        elevationGainM: 190,
        createdBy: 'u-me',
      },
      {
        id: 'r-4',
        title: 'Triathlon de Namur',
        sport: 'TRIATHLON',
        location: 'Namur',
        latitude: 50.4674,
        longitude: 4.872,
        country: 'Belgium',
        scheduledDate: isoDate(150),
        distanceCategory: 'TRI_OLYMPIC',
        distance: '1.5 / 40 / 10 km',
        swimDistanceM: 1500,
        bikeDistanceM: 40000,
        runDistanceM: 10000,
        elevationGainM: 420,
        createdBy: 'u-me',
      },
    ],
    plans: [
      {
        id: 'p-build',
        title: 'FTP build — 4 weeks',
        description: 'Two quality sessions a week, long ride on Saturday.',
        sportType: 'CYCLING',
        createdBy: 'u-me',
        startDate: null,
        durationWeeks: 4,
        status: 'DRAFT',
        athleteIds: [],
        createdAt: isoDate(-3),
        weeks: [
          {
            weekNumber: 1,
            label: 'Base',
            days: [
              { dayOfWeek: 'TUESDAY', trainingIds: ['t-sweet-spot'], scheduledWorkoutIds: [] },
              { dayOfWeek: 'THURSDAY', trainingIds: ['t-vo2'], scheduledWorkoutIds: [] },
              { dayOfWeek: 'SATURDAY', trainingIds: ['t-endurance'], scheduledWorkoutIds: [] },
            ],
          },
          { weekNumber: 2, days: [] },
          { weekNumber: 3, days: [] },
          { weekNumber: 4, label: 'Recovery', days: [] },
        ],
      },
    ],
    groups: [],
    oauthClients: [
      {
        id: 'oc-1',
        clientName: 'Claude',
        clientIdPrefix: 'mcp_7f3a',
        createdAt: isoDateTime(-20, 9),
        lastUsedAt: isoDateTime(-1, 18),
      },
      {
        id: 'oc-2',
        clientName: 'Claude Code',
        clientIdPrefix: 'mcp_91bc',
        createdAt: isoDateTime(-3, 12),
        lastUsedAt: null,
      },
    ],
    notifications: [
      {
        id: 'n-1',
        type: 'TRAINING_ASSIGNED',
        title: 'New workout assigned',
        body: 'Your coach assigned "Sweet spot 3x12".',
        data: { type: 'TRAINING_ASSIGNED', trainingId: 't-1', scheduledDate: isoDate(0) },
        read: false,
        createdAt: isoDateTime(0, 8),
      },
    ],
    athletes: [
      {
        id: 'u-2',
        displayName: 'BraveFalcon-7',
        alias: 'BraveFalcon-7',
        role: 'ATHLETE',
        ftp: 265,
        weightKg: 70,
        groups: [],
        clubs: [],
        hasCoach: true,
      },
      {
        id: 'u-3',
        displayName: 'CalmHeron-12',
        alias: 'CalmHeron-12',
        role: 'ATHLETE',
        ftp: 230,
        weightKg: 62,
        groups: [],
        clubs: [],
        hasCoach: true,
      },
    ],
    clubMembers: [
      {
        membershipId: 'm-1',
        userId: 'u-me',
        displayName: 'SwiftOtter-42',
        role: 'OWNER',
        joinedAt: '2026-02-01T10:00:00Z',
      },
      {
        membershipId: 'm-2',
        userId: 'u-2',
        displayName: 'BraveFalcon-7',
        role: 'MEMBER',
        joinedAt: '2026-03-04T10:00:00Z',
      },
      {
        membershipId: 'm-3',
        userId: 'u-3',
        displayName: 'CalmHeron-19',
        role: 'COACH',
        joinedAt: '2026-04-11T10:00:00Z',
        tags: ['Tuesday intervals'],
      },
      {
        membershipId: 'm-4',
        userId: 'u-4',
        displayName: 'QuietLynx-3',
        role: 'ADMIN',
        joinedAt: '2026-02-12T10:00:00Z',
        tags: ['Weekend endurance'],
      },
      {
        membershipId: 'm-5',
        userId: 'u-5',
        displayName: 'RapidWren-88',
        role: 'MEMBER',
        joinedAt: '2026-05-20T10:00:00Z',
        tags: ['Tuesday intervals', 'Weekend endurance'],
      },
      {
        membershipId: 'm-6',
        userId: 'u-6',
        displayName: 'SteadyMoose-11',
        role: 'MEMBER',
        joinedAt: '2026-06-02T10:00:00Z',
      },
      {
        membershipId: 'm-7',
        userId: 'u-7',
        displayName: 'BoldPuffin-5',
        role: 'MEMBER',
        joinedAt: '2026-08-15T10:00:00Z',
        tags: ['Weekend endurance'],
      },
      {
        membershipId: 'm-8',
        userId: 'u-8',
        displayName: 'KeenBadger-27',
        role: 'MEMBER',
        joinedAt: '2026-10-09T10:00:00Z',
      },
    ],
    clubPending: [
      {
        membershipId: 'm-9',
        userId: 'u-9',
        displayName: 'NewGull-14',
        role: 'MEMBER',
        joinedAt: '2026-12-02T08:30:00Z',
      },
    ],
    clubGroups: [
      { id: 'cg-1', clubId: 'c-1', name: 'Tuesday intervals', memberIds: ['u-3', 'u-5'] },
      { id: 'cg-2', clubId: 'c-1', name: 'Weekend endurance', memberIds: ['u-4', 'u-5', 'u-7'] },
    ],
    clubStats: {
      totalSwimKm: 12.4,
      totalBikeKm: 1386.5,
      totalRunKm: 142.3,
      totalSessions: 61,
      memberCount: 18,
      totalDurationHours: 74.5,
      totalTss: 4210,
      attendanceRate: 0.52,
      signUpRate: 0.84,
      showUpRate: 0.76,
      totalSignUps: 49,
      totalAttended: 37,
      clubSessionsThisWeek: 3,
      recurringAttendance: [
        {
          templateId: 'rt-1',
          templateTitle: 'Tuesday intervals',
          sport: 'CYCLING',
          dayOfWeek: 'TUESDAY',
          timeOfDay: '19:00:00',
          clubGroupId: 'cg-1',
          clubGroupName: 'Tuesday intervals',
          maxParticipants: 12,
          eligibleCount: 8,
          weeks: [
            {
              weekLabel: '10 Nov',
              sessionId: 's-a',
              cancelled: false,
              participantCount: 7,
              eligibleCount: 8,
              fillPercent: 87.5,
              attendedCount: 6,
            },
            {
              weekLabel: '17 Nov',
              sessionId: 's-b',
              cancelled: false,
              participantCount: 5,
              eligibleCount: 8,
              fillPercent: 62.5,
              attendedCount: 4,
            },
            {
              weekLabel: '24 Nov',
              sessionId: 's-c',
              cancelled: true,
              participantCount: 0,
              eligibleCount: 8,
              fillPercent: 0,
            },
            {
              weekLabel: '01 Dec',
              sessionId: 's-d',
              cancelled: false,
              participantCount: 3,
              eligibleCount: 8,
              fillPercent: 37.5,
              attendedCount: null,
            },
          ],
          athleteGrid: [
            {
              userId: 'u-3',
              displayName: 'CalmHeron-19',
              profilePicture: null,
              weekPresence: [true, true, null, false],
              weekAttended: [true, false, null, null],
            },
            {
              userId: 'u-5',
              displayName: 'RapidWren-88',
              profilePicture: null,
              weekPresence: [true, false, null, true],
              weekAttended: [true, false, null, null],
            },
          ],
        },
      ],
      sportDistribution: { CYCLING: 71, RUNNING: 22, SWIMMING: 7 },
      avgTssPerMember: 234,
      weeklyTrends: [
        {
          weekLabel: '10 Nov - 16 Nov',
          totalTss: 3650,
          totalHours: 66,
          sessionCount: 52,
          attendanceRate: 0.72,
          signUpRate: 0.86,
        },
        {
          weekLabel: '17 Nov - 23 Nov',
          totalTss: 3980,
          totalHours: 70,
          sessionCount: 57,
          attendanceRate: 0.64,
          signUpRate: 0.8,
        },
        {
          weekLabel: '24 Nov - 30 Nov',
          totalTss: 3120,
          totalHours: 55,
          sessionCount: 44,
          attendanceRate: 0.51,
          signUpRate: 0.7,
        },
        {
          weekLabel: '01 Dec - 07 Dec',
          totalTss: 4210,
          totalHours: 74.5,
          sessionCount: 61,
          attendanceRate: 0.68,
          signUpRate: 0.84,
        },
      ],
      mostActiveMembers: [
        {
          userId: 'u-5',
          displayName: 'RapidWren-88',
          totalHours: 11.5,
          sessionCount: 7,
          totalTss: 640,
        },
        {
          userId: 'u-3',
          displayName: 'CalmHeron-19',
          totalHours: 9.2,
          sessionCount: 6,
          totalTss: 512,
        },
        {
          userId: 'u-7',
          displayName: 'BoldPuffin-5',
          totalHours: 7.75,
          sessionCount: 5,
          totalTss: 430,
        },
      ],
    },
    clubEngagement: {
      days: 30,
      generatedAt: '2026-12-04T10:00:00',
      members: [
        {
          userId: 'u-5',
          displayName: 'RapidWren-88',
          role: 'MEMBER',
          commentsPosted: 14,
          reactionsGiven: 41,
          sessionsCompleted: 12,
          lastActiveAt: '2026-12-03T18:00:00',
        },
        {
          userId: 'u-3',
          displayName: 'CalmHeron-19',
          role: 'COACH',
          commentsPosted: 9,
          reactionsGiven: 22,
          sessionsCompleted: 10,
          lastActiveAt: '2026-12-04T07:00:00',
        },
        {
          userId: 'u-7',
          displayName: 'BoldPuffin-5',
          role: 'MEMBER',
          commentsPosted: 3,
          reactionsGiven: 12,
          sessionsCompleted: 6,
          lastActiveAt: '2026-11-28T12:00:00',
        },
        {
          userId: 'u-8',
          displayName: 'KeenBadger-27',
          role: 'MEMBER',
          commentsPosted: 0,
          reactionsGiven: 0,
          sessionsCompleted: 0,
          lastActiveAt: '2026-10-12T12:00:00',
        },
      ],
    },
    powerCurve: {
      5: 980,
      15: 820,
      30: 640,
      60: 480,
      120: 390,
      300: 330,
      600: 300,
      1200: 280,
      1800: 270,
      3600: 255,
      5400: 235,
      7200: 220,
    },
    zones: [
      {
        id: 'z-power',
        name: 'Coggan power',
        coachId: 'u-me',
        sportType: 'CYCLING',
        referenceType: 'FTP',
        defaultForSport: true,
        zones: [
          { label: 'Z1', low: 0, high: 55, description: 'Active recovery' },
          { label: 'Z2', low: 56, high: 75, description: 'Endurance' },
          { label: 'Z3', low: 76, high: 90, description: 'Tempo' },
          { label: 'Z4', low: 91, high: 105, description: 'Threshold' },
          { label: 'Z5', low: 106, high: 120, description: 'VO2max' },
          { label: 'Z6', low: 121, high: 150, description: 'Anaerobic' },
          { label: 'Z7', low: 151, high: 300, description: 'Neuromuscular' },
        ],
      },
      // CUSTOM systems: the athlete stores their own reference value per system id.
      {
        id: 'z-cp',
        name: 'Critical power',
        coachId: 'u-coach',
        sportType: 'CYCLING',
        referenceType: 'CUSTOM',
        referenceName: 'Critical power',
        referenceUnit: 'W',
        zones: [
          { label: 'Below CP', low: 0, high: 90, description: 'Sustainable' },
          { label: 'Around CP', low: 91, high: 105, description: 'Severe' },
          { label: 'Above CP', low: 106, high: 150, description: 'Extreme' },
        ],
      },
      {
        id: 'z-trail',
        name: 'Trail pace',
        coachId: 'u-coach',
        sportType: 'RUNNING',
        referenceType: 'CUSTOM',
        referenceName: 'Trail threshold',
        referenceUnit: 'min/km',
        zones: [
          { label: 'Easy', low: 0, high: 80, description: 'Easy' },
          { label: 'Hard', low: 81, high: 105, description: 'Hard' },
        ],
      },
    ],
  };
}
