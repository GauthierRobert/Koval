/**
 * Club race goals and fitness tests for the mock API (club c-1).
 * Shapes follow `ClubRaceGoalResponse` (models/club.model.ts) and the DTOs in
 * services/club-test.service.ts. Dates are relative to "now" so the season view stays populated.
 */

const day = 86400000;
const iso = (offsetDays) => new Date(Date.now() + offsetDays * day).toISOString().slice(0, 10);

const P = {
  me: { userId: 'u-me', displayName: 'SwiftOtter-42', profilePicture: null },
  falcon: { userId: 'u-2', displayName: 'BraveFalcon-7', profilePicture: null },
  heron: { userId: 'u-3', displayName: 'CalmHeron-19', profilePicture: null },
  lynx: { userId: 'u-4', displayName: 'QuietLynx-3', profilePicture: null },
  wren: { userId: 'u-5', displayName: 'BoldWren-88', profilePicture: null },
};

export function clubRaceGoals() {
  return [
    {
      raceId: 'r-10',
      title: 'Brussels Cross Classic',
      sport: 'RUNNING',
      raceDate: iso(16),
      distance: '10 km',
      distanceCategory: 'RUN_10K',
      location: 'Brussels',
      participants: [
        { ...P.falcon, priority: 'B', targetTime: '00:39:30' },
        { ...P.lynx, priority: 'C' },
      ],
    },
    {
      raceId: 'r-11',
      title: 'Ghent Half Marathon',
      sport: 'RUNNING',
      raceDate: iso(74),
      distance: '21.1 km',
      distanceCategory: 'RUN_HALF_MARATHON',
      location: 'Ghent',
      participants: [
        { ...P.heron, priority: 'A', targetTime: '01:24:00' },
        { ...P.falcon, priority: 'B' },
        { ...P.wren, priority: 'B', targetTime: '01:32:00' },
      ],
    },
    {
      raceId: 'r-12',
      title: 'Liège–Bastogne–Liège Challenge',
      sport: 'CYCLING',
      raceDate: iso(140),
      distance: '254 km',
      location: 'Liège',
      participants: [
        { ...P.me, priority: 'A' },
        { ...P.falcon, priority: 'A', targetTime: '08:30:00' },
        { ...P.heron, priority: 'B' },
        { ...P.lynx, priority: 'C' },
        { ...P.wren, priority: 'B' },
      ],
    },
    {
      raceId: 'r-1',
      title: 'Ironman 70.3 Westfriesland',
      sport: 'TRIATHLON',
      raceDate: iso(205),
      distance: '113 km',
      distanceCategory: 'TRI_HALF',
      location: 'Hoorn',
      participants: [{ ...P.me, priority: 'A', targetTime: '04:45:00' }, { ...P.wren, priority: 'A' }],
    },
  ];
}

const rampSegments = [
  { id: 'seg-1', order: 0, label: '20 min all-out', sportType: 'CYCLING', durationSeconds: 1200, resultUnit: 'WATTS' },
];
const ftpRule = {
  id: 'rule-1',
  target: 'FTP',
  label: 'FTP',
  unit: 'W',
  formulaExpression: '#seg_seg-1 * 0.95',
  autoApply: false,
};
const runSegments = [
  { id: 'seg-r1', order: 0, label: '5 km time trial', sportType: 'RUNNING', distanceMeters: 5000, resultUnit: 'SECONDS' },
];

export function clubTests() {
  return [
    {
      id: 't-1',
      clubId: 'c-1',
      name: '20-minute FTP test',
      description: 'Classic 20-minute effort on the trainer. Warm up 15 min first.',
      competitionMode: true,
      archived: false,
      segmentCount: 1,
      ruleCount: 1,
      iterationCount: 3,
      currentIterationId: 'it-3',
      currentIterationLabel: 'Winter 2026',
      createdAt: '2026-01-10T10:00:00Z',
    },
    {
      id: 't-2',
      clubId: 'c-1',
      name: '5 km track time trial',
      description: 'Run on the track, 12.5 laps. Pacing is up to you.',
      competitionMode: false,
      archived: false,
      segmentCount: 1,
      ruleCount: 0,
      iterationCount: 1,
      currentIterationId: 'it-r1',
      currentIterationLabel: 'Autumn block',
      createdAt: '2026-09-02T10:00:00Z',
    },
  ];
}

export function clubTestDetail(id) {
  const summary = clubTests().find((t) => t.id === id) ?? clubTests()[0];
  const isFtp = summary.id === 't-1';
  return {
    id: summary.id,
    clubId: 'c-1',
    name: summary.name,
    description: summary.description,
    createdBy: 'u-me',
    createdAt: summary.createdAt,
    updatedAt: summary.createdAt,
    competitionMode: summary.competitionMode,
    rankingMetric: isFtp ? 'TIME_OF_SEGMENT' : null,
    rankingTarget: isFtp ? 'seg-1' : null,
    rankingDirection: isFtp ? 'DESC' : null,
    segments: isFtp ? rampSegments : runSegments,
    referenceUpdates: isFtp ? [ftpRule] : [],
    currentIterationId: summary.currentIterationId,
    archived: false,
    hasResults: true,
  };
}

export function clubTestIterations(testId) {
  if (testId !== 't-1') {
    return [
      {
        id: 'it-r1', testId, clubId: 'c-1', label: 'Autumn block', startDate: iso(-20), status: 'OPEN',
        createdAt: iso(-20), segments: runSegments, referenceUpdates: [], resultCount: 1,
      },
    ];
  }
  const base = { testId, clubId: 'c-1', segments: rampSegments, referenceUpdates: [ftpRule] };
  return [
    { ...base, id: 'it-3', label: 'Winter 2026', startDate: iso(-10), status: 'OPEN', createdAt: iso(-10), resultCount: 4 },
    { ...base, id: 'it-2', label: 'Spring 2026', startDate: iso(-230), status: 'CLOSED', createdAt: iso(-230), closedAt: iso(-200), resultCount: 5 },
    { ...base, id: 'it-1', label: 'Winter 2025', startDate: iso(-360), status: 'CLOSED', createdAt: iso(-360), closedAt: iso(-330), resultCount: 3 },
  ];
}

export function clubTestResults(testId, iterationId) {
  const mk = (p, rank, watts, segId = 'seg-1') => ({
    id: `res-${iterationId}-${p.userId}`,
    iterationId,
    testId,
    clubId: 'c-1',
    athleteId: p.userId,
    athleteDisplayName: p.displayName,
    athleteProfilePicture: null,
    segmentResults: { [segId]: { value: watts, unit: segId === 'seg-1' ? 'WATTS' : 'SECONDS' } },
    computedReferences: segId === 'seg-1' ? { 'rule-1': Math.round(watts * 0.95) } : {},
    appliedUpdates: [],
    rank,
    createdAt: iso(-5),
    updatedAt: iso(-5),
    recordedBy: p.userId,
  });
  if (testId !== 't-1') return [mk(P.falcon, null, 1172, 'seg-r1')];
  return [mk(P.falcon, 1, 312), mk(P.me, 2, 289), mk(P.heron, 3, 274), mk(P.wren, 4, 251)];
}
