#!/usr/bin/env node
/**
 * Lightweight mock of the Koval backend for UI smoke tests and UX review.
 *
 * Serves realistic fixture data for the endpoints the main pages read, echoes
 * writes back, and answers anything else with an empty list. Every request that
 * has no explicit route is logged so missing fixtures are easy to spot.
 *
 *   node e2e-smoke/mock-api/server.mjs [--port 8080] [--empty] [--rich] [--role COACH|ATHLETE]
 *
 * `--empty` serves a brand-new account (no workouts, sessions, clubs, ...) to
 * exercise empty states. `--rich` adds what the default fixture leaves out: coached
 * athletes with a week, history, plans and goals; plans in every status; clubs where the
 * user is a plain member or a coach; several notifications (see rich.mjs). The smoke
 * tests assert counts on the default fixture, so extras belong in rich.mjs.
 */
// First import: pins the mock's "today" to this week's Wednesday (see clock.mjs).
import './clock.mjs';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { buildFixtures } from './fixtures.mjs';
import { buildActivityFit } from './fit.mjs';
import { aerobicTrend, paceProfile } from './running.mjs';
import { compareSessions, similarSessions } from './compare.mjs';
import {
  criticalPowerHistory,
  durability,
  explorerSessions,
  intensityDistribution,
} from './analytics.mjs';
import {
  clubRaceGoals,
  clubTestDetail,
  clubTestIterations,
  clubTestResults,
  clubTests,
} from './club-goals-tests.mjs';
import { registerClubWrites, withClubEdits } from './club-writes.mjs';
import { isActiveMember, isMembersOnly, visitedClubSessions } from './club-people.mjs';
import { applyRich, athleteOfSession, richClubSessions, richRoute } from './rich.mjs';

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const port = Number(argValue('--port', process.env.MOCK_API_PORT ?? 8080));
const buildState = ({ empty, rich, role }) => {
  const fixtures = buildFixtures({ empty, role });
  return rich && !empty ? applyRich(fixtures) : fixtures;
};
let state = buildState({
  empty: args.includes('--empty'),
  rich: args.includes('--rich'),
  role: argValue('--role', 'COACH'),
});

const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const regex = new RegExp(
    '^' +
      pattern.replace(/\//g, '\\/').replace(/:(\w+)/g, (_, k) => {
        keys.push(k);
        return '([^/]+)';
      }) +
      '$',
  );
  routes.push({ method, regex, keys, handler });
};

// ---- Test control -------------------------------------------------------------
route('POST', '/__mock/reset', (req) => {
  const q = req.query;
  state = buildState({
    empty: q.get('empty') === 'true',
    rich: q.get('rich') === 'true',
    role: q.get('role') ?? 'COACH',
  });
  return { ok: true };
});

// ---- Auth ----------------------------------------------------------------------
route('GET', '/api/auth/me', () => state.user);
// Dated threshold history: a baseline FTP raised a month ago, plus the current HR values.
route('GET', '/api/thresholds/history', () => {
  const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const u = state.user;
  const items = [];
  if (u.ftp) {
    items.push({ type: 'FTP', value: u.ftp - 12, effectiveFrom: day(-150), source: 'BASELINE' });
    items.push({ type: 'FTP', value: u.ftp, effectiveFrom: day(-30), source: 'ATHLETE' });
  }
  for (const [type, key] of [
    ['LTHR', 'lthr'],
    ['MAX_HR', 'maxHr'],
    ['RESTING_HR', 'restingHr'],
  ]) {
    if (u[key]) items.push({ type, value: u[key], effectiveFrom: day(-10), source: 'ATHLETE' });
  }
  return items;
});
route('POST', '/api/auth/role', (req) => {
  state.user.role = req.body.role;
  return state.user;
});
route('PUT', '/api/auth/me', (req) => Object.assign(state.user, req.body));
route('PATCH', '/api/auth/me', (req) => Object.assign(state.user, req.body));
// Like the backend: custom zone references are merged, a null value removes one.
route('PUT', '/api/auth/settings', (req) => {
  const { customZoneReferenceValues: custom, ...rest } = req.body ?? {};
  Object.assign(state.user, rest);
  const merged = { ...(state.user.customZoneReferenceValues ?? {}) };
  for (const [id, value] of Object.entries(custom ?? {})) {
    if (value == null) delete merged[id];
    else merged[id] = value;
  }
  state.user.customZoneReferenceValues = merged;
  state.lastSettings = req.body;
  return state.user;
});
route('GET', '/__mock/last-settings', () => state.lastSettings ?? null);
route('PATCH', '/api/auth/me/zone-reference', () => null);
route('POST', '/api/auth/cgu/accept', () => ({ ...state.user, needsCguAcceptance: false }));
route('POST', '/api/auth/onboarding', (req) => {
  Object.assign(state.user, req.body, { needsOnboarding: false, needsCguAcceptance: false });
  return { token: 'mock-token', user: state.user };
});
// Consent page of a provider that says yes at once: straight back to the callback of the app. The
// app adds its own `state` to a sign-in; a link carries the one the backend signed.
const consentUrl = (req, path, state) =>
  req.origin
    ? `${req.origin}/auth/${path}?code=mock-code${state ? `&state=${state}` : ''}`
    : 'about:blank';
const SIGNED_STATE = 'u-1.9999999999.mock';
const signIn = () => ({ token: 'mock-token', user: state.user });
route('GET', '/api/auth/strava', (req) => ({ authUrl: consentUrl(req, 'callback') }));
route('GET', '/api/auth/google', (req) => ({ authUrl: consentUrl(req, 'google/callback') }));
route('GET', '/api/auth/polar', (req) => ({ authUrl: consentUrl(req, 'polar/callback') }));
route('GET', '/api/auth/strava/callback', signIn);
route('GET', '/api/auth/google/callback', signIn);
route('GET', '/api/auth/polar/callback', signIn);
const linkApp = (key) => {
  state.user.linkedAccounts = { ...state.user.linkedAccounts, [key]: true };
  return state.user;
};
route('POST', '/api/auth/link/:provider/callback', (req) => linkApp(req.params.provider));
route('GET', '/api/auth/garmin', () => ({ authUrl: 'about:blank' }));
route('GET', '/api/auth/nolio', () => ({ authUrl: 'about:blank' }));

// ---- Strava history import -------------------------------------------------------
route('GET', '/api/integration/strava/status', () => ({
  stravaConnected: !!state.user.linkedAccounts?.strava,
  lastSyncAt: state.stravaLastSyncAt ?? null,
  memberSince: '2026-01-01T00:00:00',
}));
route('POST', '/api/integration/strava/import-history', () => {
  state.stravaLastSyncAt = new Date().toISOString().slice(0, 19);
  return {
    totalFetched: 0,
    newlyImported: 0,
    skippedDuplicates: 0,
    skippedErrors: 0,
    importedSessions: [],
  };
});
// Home-trainer rides are sent to Strava once saved (when Strava is linked).
route('POST', '/api/integration/strava/sessions/:id/upload', () =>
  state.user.linkedAccounts?.strava
    ? { status: 'UPLOADED', stravaActivityId: '900001' }
    : { status: 'NOT_CONNECTED', stravaActivityId: null },
);
route('GET', '/api/auth/nolio/callback', () => ({ token: 'mock-token', user: state.user }));

// ---- Connected apps: uniform disconnect (DELETE /api/integration/{provider}) ------
const LINKED_ACCOUNT_KEY = { nolio: 'nolioWrite' };
const AUTO_SYNC_KEY = {
  garmin: 'garminAutoPushWorkouts',
  suunto: 'suuntoAutoPushWorkouts',
  wahoo: 'wahooAutoPushWorkouts',
  zwift: 'zwiftAutoSyncWorkouts',
  nolio: 'nolioAutoSyncWorkouts',
};
route('DELETE', '/api/integration/:provider', (req) => {
  const provider = req.params.provider.toLowerCase();
  state.user.linkedAccounts = {
    ...state.user.linkedAccounts,
    [LINKED_ACCOUNT_KEY[provider] ?? provider]: false,
  };
  if (AUTO_SYNC_KEY[provider]) state.user[AUTO_SYNC_KEY[provider]] = false;
  return state.user;
});

route('GET', '/api/integration/:provider/auth', (req) => ({
  authUrl: consentUrl(req, `${req.params.provider}/callback`, SIGNED_STATE),
}));
route('POST', '/api/integration/:provider/callback', (req) =>
  linkApp(LINKED_ACCOUNT_KEY[req.params.provider] ?? req.params.provider),
);
// The "send planned workouts" switch of an app.
route('PUT', '/api/integration/:provider/auto-push', (req) => {
  state.user[AUTO_SYNC_KEY[req.params.provider]] = !!req.body.enabled;
  return state.user;
});
route('PATCH', '/api/integration/nolio/settings', (req) => {
  state.user.nolioAutoSyncWorkouts = !!req.body.autoSyncWorkouts;
});
// "Import history": three new activities the first time, nothing new after that.
route('POST', '/api/integration/:provider/import-history', (req) => {
  state.importedFrom ??= new Set();
  const again = state.importedFrom.has(req.params.provider);
  state.importedFrom.add(req.params.provider);
  return {
    totalFetched: 5,
    newlyImported: again ? 0 : 3,
    skippedDuplicates: again ? 5 : 2,
    skippedErrors: 0,
  };
});

// ---- Nolio: user's own API app ---------------------------------------------------
const nolioPersonalApp = () => ({
  configured: !!state.nolioPersonalApp,
  clientId: state.nolioPersonalApp?.clientId ?? null,
  hasWebhookSecret: !!state.nolioPersonalApp?.webhookSecret,
  webhookPath: state.nolioPersonalApp ? '/api/integration/nolio/webhook/napp_mock' : null,
  redirectUri: 'http://localhost:4200/auth/nolio/callback',
  scopes: 'real:read planned:read planned:write planned:delete',
  sharedAppAvailable: false, // prod has no shared Nolio app
});
route('GET', '/api/integration/nolio/personal-app', nolioPersonalApp);
// Some providers unconfigured, to exercise the "Unavailable" rows of Connected apps.
route('GET', '/api/integration/availability', () => ({
  strava: true,
  google: true,
  garmin: false,
  polar: true,
  coros: false,
  wahoo: false,
  suunto: true,
  nolioSharedApp: false,
  zwiftAccount: false,
}));
route('PUT', '/api/integration/nolio/personal-app', (req) => {
  state.nolioPersonalApp = { ...state.nolioPersonalApp, ...req.body };
  return nolioPersonalApp();
});
route('DELETE', '/api/integration/nolio/personal-app', () => {
  state.nolioPersonalApp = null;
  return nolioPersonalApp();
});

// ---- Trainings -----------------------------------------------------------------
route('GET', '/api/trainings', () => state.trainings);
// Library list: paged summaries (no blocks), favorites first then newest, like the backend.
route('GET', '/api/trainings/summary', (req) => {
  const size = Number(req.query.get('size') ?? 20);
  const number = Number(req.query.get('page') ?? 0);
  const sorted = [...state.trainings].sort(
    (a, b) =>
      Number(!!b.favorite) - Number(!!a.favorite) ||
      String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')),
  );
  const content = sorted
    .slice(number * size, (number + 1) * size)
    .map(({ blocks: _blocks, ...summary }) => summary);
  const totalElements = sorted.length;
  return {
    content,
    page: { size, number, totalElements, totalPages: Math.ceil(totalElements / size) },
  };
});
route('GET', '/api/trainings/received', () => state.received);
route('GET', '/api/trainings/tags', () => [
  ...new Set(state.trainings.flatMap((t) => t.tags ?? [])),
]);
route(
  'GET',
  '/api/trainings/:id',
  (req) => state.trainings.find((t) => t.id === req.params.id) ?? notFound(),
);
route('POST', '/api/trainings', (req) => {
  const t = { ...req.body, id: `t-${Date.now()}`, createdAt: new Date().toISOString() };
  state.trainings.unshift(t);
  return t;
});
route('PUT', '/api/trainings/:id', (req) => {
  const i = state.trainings.findIndex((t) => t.id === req.params.id);
  if (i >= 0) state.trainings[i] = { ...state.trainings[i], ...req.body };
  return state.trainings[i] ?? notFound();
});
route('DELETE', '/api/trainings/:id', (req) => {
  state.trainings = state.trainings.filter((t) => t.id !== req.params.id);
  return null;
});
route('POST', '/api/trainings/:id/duplicate', (req) => {
  const src = state.trainings.find((t) => t.id === req.params.id);
  const copy = { ...src, id: `t-${Date.now()}`, title: `${src?.title} (copy)` };
  state.trainings.unshift(copy);
  return copy;
});
route('POST', '/api/trainings/:id/favorite', (req) => {
  const t = state.trainings.find((x) => x.id === req.params.id);
  if (t) t.favorite = !t.favorite;
  return t;
});

// ---- Sessions / history / metrics ---------------------------------------------
route('GET', '/api/sessions', (req) => {
  const sessions = state.sessions;
  if (req.query.has('weeks') || req.query.has('before') || req.query.has('windowEnd')) {
    return {
      sessions,
      windowStart: new Date(Date.now() - 56 * 86400e3).toISOString().slice(0, 10),
      windowEnd: new Date().toISOString().slice(0, 10),
      hasMore: false,
    };
  }
  // Like the backend: always one page (default size 50, capped at 200).
  const size = Math.min(Math.max(Number(req.query.get('size') ?? 50) || 50, 1), 200);
  const page = Math.max(Number(req.query.get('page') ?? 0) || 0, 0);
  return {
    content: sessions.slice(page * size, (page + 1) * size),
    page: {
      size,
      number: page,
      totalElements: sessions.length,
      totalPages: Math.ceil(sessions.length / size),
    },
  };
});
// Saving a session: like the backend, a re-upload (same finish time + duration) is a duplicate.
route('POST', '/api/sessions', (req) => {
  const b = req.body ?? {};
  const dup = state.sessions.find(
    (x) =>
      b.completedAt &&
      x.completedAt === b.completedAt &&
      x.totalDurationSeconds === b.totalDurationSeconds,
  );
  if (dup)
    throw new HttpError(400, 'This activity is already in your history', 'SESSION_DUPLICATE');
  const saved = {
    id: `s-new-${state.sessions.length + 1}`,
    completedAt: b.completedAt ?? new Date().toISOString().slice(0, 19),
    ...b,
  };
  state.sessions.unshift(saved);
  return saved;
});
// Like the backend, a stored file shows on its session (a second import is then a plain duplicate).
route('POST', '/api/sessions/:id/fit', (req) => {
  const s = state.sessions.find((x) => x.id === req.params.id);
  if (s) s.fitFileId = `fit-${s.id}`;
  return null;
});
// Stored FIT file: a synthetic activity matching the session's sport and duration.
route('GET', '/api/sessions/:id/fit', (req) => {
  const s = state.sessions.find((x) => x.id === req.params.id);
  if (!s?.fitFileId) notFound();
  return buildActivityFit({
    sport: s.sportType,
    startUnix: Math.round(new Date(s.completedAt).getTime() / 1000) - s.totalDurationSeconds,
    durationSec: s.totalDurationSeconds,
    movingSec: s.movingTimeSeconds,
    effort: s.effort,
  });
});
// The activity list, with its filters.
route('GET', '/api/sessions/window', (req) => {
  const q = (key) => req.query.get(key);
  const within = (value, min, max) =>
    (min == null || value >= Number(min)) && (max == null || value <= Number(max));
  return {
    sessions: state.sessions.filter(
      (s) =>
        (!q('sport') || s.sportType === q('sport')) &&
        (!q('from') || s.completedAt.slice(0, 10) >= q('from')) &&
        (!q('to') || s.completedAt.slice(0, 10) <= q('to')) &&
        within(s.totalDurationSeconds, q('durationMinSec'), q('durationMaxSec')) &&
        within(s.tss ?? 0, q('tssMin'), q('tssMax')),
    ),
    windowStart: new Date(Date.now() - 56 * 86400e3).toISOString().slice(0, 10),
    windowEnd: new Date().toISOString().slice(0, 10),
    hasMore: false,
  };
});
route('GET', '/api/sessions/pmc', () => state.pmc);
route('GET', '/api/sessions/calendar', () => state.sessions);
route('GET', '/api/sessions/volume', (req) => volume(req.query.get('groupBy') ?? 'week'));
route('GET', '/api/sessions/power-curve', () => state.powerCurve);
route('GET', '/api/sessions/personal-records', () => state.powerCurve);
// Best effort per duration with the ride it came from. Queries without `from` or starting before 2022 are the
// all-time view; a recent window gets slightly lower values, with new bests at 1 and 20 min.
route('GET', '/api/sessions/power-records', (req) => {
  const rides = state.sessions.filter((s) => s.sportType === 'CYCLING');
  if (!rides.length) return [];
  // No `from` is the all-time view (the backend starts at the athlete's first ride).
  const from = req.query.get('from');
  const allTime = !from || from < '2022';
  const best = { ...state.powerCurve, 1200: 292 };
  return Object.entries(best).map(([d, watts], i) => {
    const pr = d === '60' || d === '1200';
    const ride = allTime && !pr ? (rides[(i % (rides.length - 1)) + 1] ?? rides[0]) : rides[0];
    return {
      durationSeconds: Number(d),
      watts: allTime || pr ? watts : Math.round(watts * (0.9 + (i % 3) * 0.03)),
      sessionId: ride.id,
      sessionTitle: ride.title,
      date: String(ride.completedAt).slice(0, 10),
    };
  });
});
// Running analytics (pace profile, aerobic trend, threshold pace from critical speed).
route('GET', '/api/sessions/running/pace-profile', (req) => paceProfile(state, req.query));
route('GET', '/api/sessions/running/aerobic-trend', (req) => aerobicTrend(state, req.query));
route('POST', '/api/sessions/running/threshold-pace', (req) => {
  const { suggestedThresholdPaceSecondsPerKm: pace } = paceProfile(state, req.query);
  const previous = state.user.functionalThresholdPace ?? null;
  state.user.functionalThresholdPace = pace ?? previous;
  return {
    thresholdPaceSecondsPerKm: state.user.functionalThresholdPace,
    previousSecondsPerKm: previous,
  };
});
route('GET', '/api/sessions/:id/power-curve', () => state.powerCurve);
// Cross-session analytics (analytics.mjs): explorer, intensity distribution, CP history, durability.
route('GET', '/api/analytics/explorer/sessions', (req) => explorerSessions(state, req.query));
route('GET', '/api/analytics/explorer/charts', () => (state.savedCharts ??= []));
route('POST', '/api/analytics/explorer/charts', (req) => {
  const chart = { ...req.body, id: `chart-${Date.now()}`, createdAt: new Date().toISOString() };
  (state.savedCharts ??= []).unshift(chart);
  return chart;
});
route('DELETE', '/api/analytics/explorer/charts/:id', (req) => {
  state.savedCharts = (state.savedCharts ?? []).filter((c) => c.id !== req.params.id);
  return null;
});
route('GET', '/api/analytics/intensity-distribution', (req) =>
  intensityDistribution(state, req.query),
);
route('GET', '/api/analytics/power/critical-power', (req) =>
  criticalPowerHistory(state, req.query),
);
route('GET', '/api/analytics/power/durability', (req) => durability(state, req.query));
// Planned workouts an activity may be the result of: like the backend, same sport, within 3 days,
// still pending. Linking completes the workout, unlinking puts it back.
route('GET', '/api/sessions/:id/link-candidates', (req) => {
  const s = state.sessions.find((x) => x.id === req.params.id) ?? notFound();
  const day = (iso) => Date.parse(String(iso).slice(0, 10)) / 86400e3;
  return state.schedule
    .filter((w) => w.status === 'PENDING' && w.sportType === s.sportType)
    .map((w) => ({ w, apart: Math.abs(day(w.scheduledDate) - day(s.completedAt)) }))
    .filter(({ apart }) => apart <= 3)
    .sort((a, b) => a.apart - b.apart)
    .map(({ w, apart }) => ({
      scheduledWorkoutId: w.id,
      title: w.title,
      sport: w.sportType,
      scheduledDate: w.scheduledDate,
      plannedDurationSeconds: w.totalDurationSeconds,
      totalScore: apart ? 50 : 80,
      sportScore: 30,
      dateScore: apart ? 0 : 30,
      durationScore: 20,
      titleScore: 10,
    }));
});
route('POST', '/api/sessions/:id/link/:workoutId', (req) => {
  const s = state.sessions.find((x) => x.id === req.params.id) ?? notFound();
  const w = state.schedule.find((x) => x.id === req.params.workoutId) ?? notFound();
  w.status = 'COMPLETED';
  w.sessionId = s.id;
  return Object.assign(s, { scheduledWorkoutId: w.id });
});
route('POST', '/api/sessions/:id/unlink-schedule', (req) => {
  const s = state.sessions.find((x) => x.id === req.params.id) ?? notFound();
  const w = state.schedule.find((x) => x.id === s.scheduledWorkoutId);
  if (w) Object.assign(w, { status: 'PENDING', sessionId: null });
  return Object.assign(s, { scheduledWorkoutId: null });
});
route('POST', '/api/sessions/:id/mark-unplanned', (req) => {
  const s = state.sessions.find((x) => x.id === req.params.id) ?? notFound();
  return Object.assign(s, { unplanned: true });
});
route('GET', '/api/sessions/:id/race-candidates', () => []);
route('GET', '/api/sessions/:id/similar', (req) => similarSessions(state, req.params.id));
route('POST', '/api/sessions/compare', (req) => {
  const report = compareSessions(state, req.body?.sessionIds ?? []);
  if (!report) throw new HttpError(400, 'Pick 2-4 sessions of the same sport');
  return report;
});
route('GET', '/api/sessions/:id/analyses', () => []);
route('GET', '/api/sessions/alignment/history', () => []);
route('GET', '/api/sessions/:id/alignment/estimate', () => ({
  score: 92,
  factors: [
    { name: 'tss', weight: 0.5, planned: 55, actual: 50, ratioPercent: 91 },
    { name: 'duration', weight: 0.5, planned: 2400, actual: 2280, ratioPercent: 95 },
  ],
}));
for (const who of ['athlete', 'coach']) {
  route('PUT', `/api/sessions/:id/alignment/${who}`, (req) => {
    const s = state.sessions.find((x) => x.id === req.params.id) ?? notFound();
    s.alignmentScore = {
      ...s.alignmentScore,
      [`${who}Score`]: req.body.score,
      [`${who}Note`]: req.body.note,
      [`${who}SetAt`]: new Date().toISOString(),
    };
    return s;
  });
}
route(
  'GET',
  '/api/sessions/:id',
  (req) => state.sessions.find((s) => s.id === req.params.id) ?? notFound(),
);
route('PATCH', '/api/sessions/:id', (req) => {
  const s = state.sessions.find((x) => x.id === req.params.id);
  // Like the backend: without another load, the rating gives one.
  const rpe = req.body?.rpe;
  if (s && rpe && (s.tss == null || s.tssSource === 'RPE')) {
    s.tss = Math.round((s.totalDurationSeconds / 3600) * (rpe / 10) ** 2 * 100);
    s.tssSource = 'RPE';
  }
  return Object.assign(s ?? {}, req.body);
});
route('DELETE', '/api/sessions/:id', (req) => {
  state.sessions = state.sessions.filter((s) => s.id !== req.params.id);
  return null;
});

// ---- Schedule ------------------------------------------------------------------
route('GET', '/api/schedule', () => state.schedule);
route('POST', '/api/schedule', (req) => {
  const training = state.trainings.find((t) => t.id === req.body.trainingId);
  const sw = {
    id: `sw-${Date.now()}`,
    athleteId: state.user.id,
    assignedBy: state.user.id,
    status: 'PENDING',
    sportType: training?.sportType ?? 'CYCLING',
    trainingTitle: training?.title,
    title: training?.title,
    tss: training?.estimatedTss,
    totalDurationSeconds: training?.estimatedDurationSeconds,
    estimatedDistance: training?.estimatedDistance,
    ...req.body,
  };
  state.schedule.push(sw);
  return sw;
});
route('POST', '/api/schedule/:id/unskip', (req) => {
  const sw = state.schedule.find((s) => s.id === req.params.id);
  // Like the backend: missed once its date is before yesterday.
  const yesterday = new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
  if (sw) sw.status = sw.scheduledDate < yesterday ? 'MISSED' : 'PENDING';
  return sw;
});
for (const action of ['complete', 'skip']) {
  route('POST', `/api/schedule/:id/${action}`, (req) => {
    const sw = state.schedule.find((s) => s.id === req.params.id);
    if (sw) sw.status = action === 'complete' ? 'COMPLETED' : 'SKIPPED';
    return sw;
  });
}
route('PATCH', '/api/schedule/:id/reschedule', (req) => {
  const sw = state.schedule.find((s) => s.id === req.params.id);
  if (sw) {
    sw.scheduledDate = req.body.newDate ?? req.body.scheduledDate ?? sw.scheduledDate;
    sw.status = 'PENDING'; // a moved MISSED workout is planned again
  }
  return sw;
});
route('PUT', '/api/schedule/:id/feedback', (req) => {
  const sw = state.schedule.find((s) => s.id === req.params.id);
  if (!sw) notFound();
  const { comment = null, feeling = null, rpe = null } = req.body ?? {};
  sw.feedback = { comment, feeling, rpe, updatedAt: new Date().toISOString() };
  return sw;
});
// Manual send of a scheduled workout to the connected apps that take planned workouts.
const syncTarget = (sw, providerId) => ({
  providerId,
  autoPush: !!state.user[AUTO_SYNC_KEY[providerId]],
  supported: true,
  status: sw.syncStatus?.[providerId] ?? null,
  error: null,
  lastSyncedAt: null,
});
route('GET', '/api/schedule/:id/sync', (req) => {
  const sw = state.schedule.find((s) => s.id === req.params.id);
  if (!sw) notFound();
  return ['garmin', 'wahoo', 'suunto', 'nolio']
    .filter((p) => state.user.linkedAccounts?.[LINKED_ACCOUNT_KEY[p] ?? p])
    .map((p) => syncTarget(sw, p));
});
route('POST', '/api/schedule/:id/sync/:provider', (req) => {
  const sw = state.schedule.find((s) => s.id === req.params.id);
  if (!sw) notFound();
  sw.syncStatus = { ...sw.syncStatus, [req.params.provider]: 'SYNCED' };
  return syncTarget(sw, req.params.provider);
});
// Send a library workout to a connected app without planning it (Garmin, Wahoo, Suunto).
route('GET', '/api/trainings/:id/send', () =>
  ['garmin', 'wahoo', 'suunto']
    .filter((p) => state.user.linkedAccounts?.[p])
    .map((providerId) => ({ providerId, supported: true, sentAt: null })),
);
route('POST', '/api/trainings/:id/send/:provider', (req) => ({
  providerId: req.params.provider,
  supported: true,
  sentAt: new Date().toISOString(),
}));
route('DELETE', '/api/schedule/:id', (req) => {
  state.schedule = state.schedule.filter((s) => s.id !== req.params.id);
  return null;
});

// ---- Generic collections (clubs, goals, races, plans, zones, groups, ...) -----
const collection = (base, key) => {
  route('GET', base, () => state[key]);
  route(
    'GET',
    `${base}/:id`,
    (req) => state[key].find((x) => x.id === req.params.id) ?? notFound(),
  );
  route('POST', base, (req) => {
    const item = { id: `${key}-${Date.now()}`, ...req.body };
    state[key].push(item);
    return item;
  });
  route('PUT', `${base}/:id`, (req) => {
    const item = state[key].find((x) => x.id === req.params.id);
    return Object.assign(item ?? {}, req.body);
  });
  route('DELETE', `${base}/:id`, (req) => {
    state[key] = state[key].filter((x) => x.id !== req.params.id);
    return null;
  });
};
// Before `/api/clubs/:id` of the club files: the first match answers.
route('GET', '/api/clubs/my-roles', () =>
  state.clubs.map((c) => ({ clubId: c.id, clubName: c.name, role: c.currentMemberRole })),
);
registerClubWrites({
  route,
  getState: () => state,
  clubSessionsFor: (clubId) => clubSessionsFor(clubId),
  refuse: (status, message, code) => {
    throw new HttpError(status, message, code);
  },
});
// Club feed: a pinned spotlight plus a mix of announcements and completions (empty for a new account).
const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString().slice(0, 19);
const clubFeed = () => ({
  pinned: [
    {
      id: 'fe-spot',
      type: 'MEMBER_SPOTLIGHT',
      pinned: true,
      createdAt: hoursAgo(30),
      updatedAt: hoursAgo(30),
      authorId: 'u-me',
      authorName: 'Alex Rider',
      spotlightedUserId: 'u-2',
      spotlightedDisplayName: 'BraveFalcon-7',
      spotlightTitle: 'First sub-3h gran fondo',
      spotlightBadge: 'MILESTONE',
      spotlightMessage:
        'Paced the climbs perfectly and still had legs for the final sprint. Huge work.',
      spotlightExpiresAt: new Date(Date.now() + 5 * 86400_000).toISOString(),
      reactions: { fire: ['u-3', 'u-me'], clap: ['u-3'] },
      comments: [],
    },
  ],
  items: [
    {
      id: 'fe-ann',
      type: 'COACH_ANNOUNCEMENT',
      pinned: false,
      createdAt: hoursAgo(3),
      updatedAt: hoursAgo(3),
      authorId: 'u-me',
      authorName: 'Alex Rider',
      announcementContent:
        'Saturday ride moves to 8:00 because of the forecast. Same meeting point at the Bois de la Cambre entrance. Bring a rain jacket.',
      reactions: { muscle: ['u-2', 'u-3'] },
      comments: [
        {
          id: 'cm-1',
          userId: 'u-2',
          displayName: 'BraveFalcon-7',
          content: 'Works for me, see you there.',
          createdAt: hoursAgo(2),
          reactions: { heart: ['u-me'] },
        },
        {
          id: 'cm-2',
          userId: 'u-me',
          displayName: 'Alex Rider',
          content: 'Great, I will bring spare tubes.',
          createdAt: hoursAgo(1),
          parentCommentId: 'cm-1',
        },
      ],
    },
    {
      id: 'fe-comp',
      type: 'SESSION_COMPLETION',
      pinned: false,
      createdAt: hoursAgo(20),
      updatedAt: hoursAgo(20),
      clubSessionId: 'cs-2',
      sessionTitle: 'Track intervals',
      sessionSport: 'RUNNING',
      sessionScheduledAt: hoursAgo(22),
      completions: [
        {
          userId: 'u-2',
          displayName: 'BraveFalcon-7',
          completedSessionId: 's-a',
          stravaActivityId: '123',
          completedAt: hoursAgo(21),
        },
        {
          userId: 'u-3',
          displayName: 'CalmHeron-19',
          completedSessionId: 's-b',
          completedAt: hoursAgo(21),
        },
        {
          userId: 'u-me',
          displayName: 'Alex Rider',
          completedSessionId: 's-c',
          completedAt: hoursAgo(20),
        },
      ],
      kudosGivenBy: [],
      reactions: {},
      comments: [],
    },
    {
      id: 'fe-race',
      type: 'RACE_COMPLETION',
      pinned: false,
      createdAt: hoursAgo(80),
      updatedAt: hoursAgo(80),
      raceTitle: 'Brussels 10K',
      raceDate: hoursAgo(84).slice(0, 10),
      raceCompletions: [
        {
          userId: 'u-3',
          displayName: 'CalmHeron-19',
          finishTime: '41:12',
          stravaActivityId: '456',
        },
        { userId: 'u-2', displayName: 'BraveFalcon-7', finishTime: '44:50' },
      ],
      kudosGivenBy: ['u-me'],
      reactions: { party: ['u-me', 'u-2'] },
      comments: [],
    },
  ],
  page: 0,
  hasMore: false,
});
route('GET', '/api/clubs/:id/feed', () =>
  state.clubs.length ? clubFeed() : { pinned: [], items: [], page: 0, hasMore: false },
);
route('GET', '/api/clubs/:id/invite-codes', (req) => [
  { id: 'ic-1', code: 'RIDE4K2X', clubId: req.params.id, active: true, currentUses: 3, maxUses: 0 },
]);
route('GET', '/api/clubs/:id/stats/weekly', () => null);
// Race goals and fitness tests (club-goals-tests.mjs); empty for a brand-new account.
const hasClubs = () => state.clubs.length > 0;
route('GET', '/api/clubs/:id/race-goals', () => (hasClubs() ? clubRaceGoals() : []));
route('GET', '/api/clubs/:id/tests/presets', () => []);
route('GET', '/api/clubs/:id/tests/:testId/iterations/:itId/results', (req) =>
  hasClubs() ? clubTestResults(req.params.testId, req.params.itId) : [],
);
route('GET', '/api/clubs/:id/tests/:testId/iterations', (req) =>
  hasClubs() ? clubTestIterations(req.params.testId) : [],
);
route('GET', '/api/clubs/:id/tests/:testId/me/history', () => []);
route('GET', '/api/clubs/:id/tests/:testId', (req) => clubTestDetail(req.params.testId));
route('GET', '/api/clubs/:id/tests', () => (hasClubs() ? clubTests() : []));
route('GET', '/api/clubs/:id/stats/extended', () => state.clubStats ?? null);
route('GET', '/api/clubs/:id/members/pending', () => state.clubPending ?? []);
route(
  'GET',
  '/api/clubs/:id/feed/engagement-insights',
  (req) =>
    state.clubEngagement ?? {
      members: [],
      days: Number(req.query.get('days') ?? 30),
      generatedAt: new Date().toISOString(),
    },
);
// Spring `PagedModel` (VIA_DTO): totals are nested under `page`, as the real backend sends them.
const pagedModel = (content) => ({
  content,
  page: { size: 20, number: 0, totalElements: content.length, totalPages: 1 },
});
route('GET', '/api/races/browse', (req) =>
  pagedModel(
    state.races.filter(
      (r) =>
        r.sport === req.query.get('sport') &&
        (r.country ?? '') === (req.query.get('country') ?? ''),
    ),
  ),
);
route('GET', '/api/races/map', () =>
  state.races
    .filter((r) => r.latitude != null && r.longitude != null)
    .map(
      ({
        id,
        title,
        sport,
        location,
        country,
        scheduledDate,
        distanceCategory,
        verified,
        latitude,
        longitude,
      }) => ({
        id,
        title,
        sport,
        location,
        country,
        scheduledDate,
        distanceCategory,
        verified: !!verified,
        latitude,
        longitude,
      }),
    ),
);
route('GET', '/api/races/facets/sports', () =>
  [...new Set(state.races.map((r) => r.sport))].map((sport) => ({
    sport,
    raceCount: state.races.filter((r) => r.sport === sport).length,
    countryCount: 1,
  })),
);
route('GET', '/api/races/facets/countries', (req) => {
  const races = state.races.filter((r) => r.sport === req.query.get('sport'));
  return [...new Set(races.map((r) => r.country ?? ''))].map((country) => ({
    country,
    raceCount: races.filter((r) => (r.country ?? '') === country).length,
  }));
});
// Club sessions + gazette drafts (the composer links a recap to a session the member joined).
const dayOffset = (d, hour = 7) => {
  const t = new Date();
  t.setDate(t.getDate() + d);
  t.setHours(hour, 0, 0, 0);
  return t.toISOString().slice(0, 19);
};
const clubSessionsFor = (clubId) =>
  withClubEdits(
    state,
    clubId,
    (state.rich && richClubSessions(clubId, dayOffset)) ||
      (clubId === 'c-1' ? baseClubSessions(clubId) : visitedClubSessions(clubId, dayOffset)),
  );
const baseClubSessions = (clubId) => [
  {
    id: 'cs-1',
    clubId,
    createdBy: 'u-coach',
    title: 'Saturday group ride',
    sport: 'CYCLING',
    scheduledAt: dayOffset(-3),
    participantIds: [state.user.id],
    createdAt: dayOffset(-10),
    // Lists carry no route points: the card fetches them from /route.
    gpxFileName: 'saturday-loop.gpx',
  },
  {
    id: 'cs-2',
    clubId,
    createdBy: 'u-coach',
    title: 'Track intervals',
    sport: 'RUNNING',
    scheduledAt: dayOffset(-2, 19),
    participantIds: ['u-other'],
    createdAt: dayOffset(-10),
  },
  {
    id: 'cs-3',
    clubId,
    createdBy: 'u-3',
    title: 'Evening recovery spin',
    sport: 'CYCLING',
    scheduledAt: dayOffset(0, 18),
    durationMinutes: 60,
    location: 'Bois de la Cambre',
    recurringTemplateId: 'rt-1',
    maxParticipants: 12,
    participantIds: ['u-2', 'u-3'],
    createdAt: dayOffset(-10),
    linkedTrainings: [
      {
        trainingId: 't-1',
        trainingTitle: 'Z2 endurance 60min',
        trainingDescription: 'Steady zone 2 with 3 short cadence drills.',
      },
    ],
  },
  {
    id: 'cs-4',
    clubId,
    createdBy: 'u-me',
    title: 'Saturday long ride',
    sport: 'CYCLING',
    scheduledAt: dayOffset(1, 8),
    durationMinutes: 180,
    location: 'Place Flagey',
    meetingPointLat: 50.827,
    meetingPointLon: 4.372,
    maxParticipants: 3,
    participantIds: ['u-me', 'u-2', 'u-3'],
    waitingList: [{ userId: 'u-4', joinedAt: dayOffset(-1) }],
    createdAt: dayOffset(-5),
    description:
      'Rolling 90 km through the Pajottenland. Regroup on every climb, coffee stop in Gooik.',
  },
  {
    id: 'cs-5',
    clubId,
    createdBy: 'u-3',
    title: 'Pool technique',
    sport: 'SWIMMING',
    scheduledAt: dayOffset(1, 12),
    durationMinutes: 45,
    location: 'Piscine Victor Boin',
    participantIds: [],
    createdAt: dayOffset(-5),
    cancelled: true,
    cancellationReason: 'Pool closed for maintenance.',
  },
  {
    id: 'cs-6',
    clubId,
    createdBy: 'u-2',
    title: 'Sunday easy run',
    sport: 'RUNNING',
    scheduledAt: dayOffset(2, 9),
    durationMinutes: 50,
    location: 'Parc de Woluwe',
    category: 'OPEN',
    participantIds: ['u-2'],
    createdAt: dayOffset(-2),
  },
];
/** A short loop south of Brussels for the session that has a GPX; none for the others. */
const sessionRoute = (sessionId) =>
  sessionId !== 'cs-1'
    ? []
    : Array.from({ length: 40 }, (_, i) => ({
        lat: 50.8 + 0.02 * Math.sin((i / 39) * 2 * Math.PI),
        lon: 4.38 + 0.03 * (1 - Math.cos((i / 39) * 2 * Math.PI)),
        elevation: 80 + 25 * Math.sin((i / 39) * 4 * Math.PI),
        distance: i * 650,
      }));
route('GET', '/api/clubs/:id/sessions/:sessionId/route', (req) =>
  sessionRoute(req.params.sessionId),
);
route('GET', '/api/clubs/:id/sessions', (req) =>
  // A public club shows its agenda to visitors too.
  [...state.clubs, ...state.publicClubs].some((c) => c.id === req.params.id)
    ? clubSessionsFor(req.params.id)
    : [],
);
// The calendar's view of the same sessions, from the caller's side (joined / waiting list).
const calendarClubSession = (club, cs) => {
  const waiting = (cs.waitingList ?? []).findIndex((w) => w.userId === state.user.id);
  return {
    ...cs,
    clubName: club.name,
    joined: cs.participantIds?.includes(state.user.id) ?? false,
    onWaitingList: waiting >= 0,
    waitingListPosition: waiting + 1,
    linkedTrainingTitle: cs.linkedTrainings?.[0]?.trainingTitle,
  };
};
route('GET', '/api/schedule/club-sessions', () =>
  state.clubs
    .filter((club) => isActiveMember(state, club.id))
    .flatMap((club) => clubSessionsFor(club.id).map((cs) => calendarClubSession(club, cs))),
);
const currentEdition = (clubId) => ({
  id: 'ge-1',
  clubId,
  editionNumber: 12,
  periodStart: dayOffset(-6, 0),
  periodEnd: dayOffset(2, 0),
  status: 'DRAFT',
  publishedAt: null,
  publishedByUserId: null,
  includedSections: [],
  statsSnapshot: null,
  leaderboardSnapshot: [],
  topSessions: [],
  mostActiveMembers: [],
  milestones: [],
  viewCount: 0,
  comments: [],
  hasPdf: false,
});
route('GET', '/api/clubs/:id/gazette/editions/current', (req) => currentEdition(req.params.id));
route('GET', '/api/clubs/:id/gazette/editions/current/posts/mine', () => []);
route('GET', '/api/clubs/:id/gazette/editions/drafts', (req) => [currentEdition(req.params.id)]);
route('GET', '/api/clubs/:id/gazette/editions/:editionId/posts', () => ({
  posts: [],
  othersDraftCount: 0,
}));
route('POST', '/api/clubs/:id/gazette/editions/:editionId/posts', (req) => ({
  id: 'gp-new',
  ...req.body,
  photos: [],
}));
// A published past edition members can read and comment on.
const publishedEdition = (clubId) => ({
  ...currentEdition(clubId),
  id: 'ge-pub',
  editionNumber: 11,
  status: 'PUBLISHED',
  periodStart: dayOffset(-13, 0),
  periodEnd: dayOffset(-6, 0),
  publishedAt: dayOffset(-5),
  hasPdf: true,
  comments: (state.gazetteComments ??= []),
});
route('GET', '/api/clubs/:id/gazette/editions', (req) => {
  const e = publishedEdition(req.params.id);
  return [
    {
      id: e.id,
      editionNumber: e.editionNumber,
      periodStart: e.periodStart,
      periodEnd: e.periodEnd,
      status: e.status,
      publishedAt: e.publishedAt,
      hasPdf: true,
    },
  ];
});
route('GET', '/api/clubs/:id/gazette/editions/:editionId', (req) =>
  req.params.editionId === 'ge-pub'
    ? publishedEdition(req.params.id)
    : currentEdition(req.params.id),
);
route('POST', '/api/clubs/:id/gazette/editions/:editionId/read', () => null);
route('POST', '/api/clubs/:id/gazette/editions/:editionId/comments', (req) => {
  const c = {
    id: `gc-${Date.now()}`,
    userId: state.user.id,
    displayName: state.user.displayName,
    profilePicture: null,
    content: req.body.content,
    createdAt: new Date().toISOString().slice(0, 19),
  };
  (state.gazetteComments ??= []).push(c);
  return c;
});
// Club invite links: BADCODE is rejected, any other code joins Brussels Riders.
route('POST', '/api/clubs/redeem-invite', (req) => {
  if (req.body?.code === 'BADCODE')
    throw new HttpError(400, 'This invite code is no longer valid.');
  return { id: 'm-new', clubId: 'c-1', userId: state.user.id, role: 'MEMBER', status: 'ACTIVE' };
});
route('GET', '/api/clubs/mine', () => state.clubs);
route('GET', '/api/clubs/public', () => state.publicClubs);
collection('/api/clubs', 'clubs');
// Like the backend, a new goal comes back with its race embedded.
route('POST', '/api/goals', (req) => {
  const race = state.races.find((r) => r.id === req.body.raceId);
  const goal = { id: `goals-${Date.now()}`, ...req.body, ...(race ? { race } : {}) };
  state.goals.push(goal);
  return goal;
});
collection('/api/goals', 'goals');

// ---- Wellness (daily HRV / resting HR / sleep log) ---------------------------------
// Entries live in state.wellnessEntries (none for a brand-new account); the trend is a
// simplified version of the backend's (averages + 7-day HRV / resting-HR baseline).
const wellnessEntries = () => (state.wellnessEntries ??= []);
const wellnessAvg = (list, key) => {
  const vals = list.map((e) => e[key]).filter((v) => typeof v === 'number');
  return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
};
const wellnessAverages = (list) => ({
  entries: list.length,
  ...Object.fromEntries(
    [
      'hrvRmssd',
      'restingHr',
      'sleepHours',
      'sleepQuality',
      'fatigue',
      'soreness',
      'stress',
      'mood',
    ].map((k) => [k, wellnessAvg(list, k)]),
  ),
});
const dayKeyOffset = (key, days) => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
route('GET', '/api/wellness', (req) => {
  const to = req.query.get('to') ?? new Date().toISOString().slice(0, 10);
  const from = req.query.get('from') ?? dayKeyOffset(to, -27);
  return wellnessEntries()
    .filter((e) => e.date >= from && e.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date));
});
route('GET', '/api/wellness/trend', (req) => {
  const asOf = req.query.get('asOf') ?? new Date().toISOString().slice(0, 10);
  const window = wellnessEntries()
    .filter((e) => e.date <= asOf && e.date > dayKeyOffset(asOf, -28))
    .sort((a, b) => a.date.localeCompare(b.date));
  const latest = window.at(-1) ?? null;
  const before = latest
    ? window.filter((e) => e.date < latest.date && e.date >= dayKeyOffset(latest.date, -7))
    : [];
  const hrvBaseline = before.length >= 3 ? wellnessAvg(before, 'hrvRmssd') : null;
  const restingHrBaseline = before.length >= 3 ? wellnessAvg(before, 'restingHr') : null;
  const hrvDeviationPct =
    hrvBaseline && latest?.hrvRmssd != null
      ? Math.round(((latest.hrvRmssd - hrvBaseline) / hrvBaseline) * 1000) / 10
      : null;
  const restingHrDeviation =
    restingHrBaseline && latest?.restingHr != null ? latest.restingHr - restingHrBaseline : null;
  const hrv = hrvDeviationPct ?? 0;
  const rhr = restingHrDeviation ?? 0;
  const signal =
    hrvDeviationPct == null && restingHrDeviation == null
      ? null
      : hrv <= -15 || rhr >= 7
        ? 'LOW'
        : hrv <= -7 || rhr >= 4
          ? 'CAUTION'
          : 'GOOD';
  return {
    asOf,
    latest,
    last7: wellnessAverages(window.filter((e) => e.date > dayKeyOffset(asOf, -7))),
    last28: wellnessAverages(window),
    hrvBaseline,
    hrvDeviationPct,
    restingHrBaseline,
    restingHrDeviation,
    signal,
    entries: window,
  };
});
route('GET', '/api/wellness/athletes/:athleteId', () => []);
route('PUT', '/api/wellness/:date', (req) => {
  const list = wellnessEntries();
  const entry = { id: `wellness-${req.params.date}`, date: req.params.date, ...req.body };
  const i = list.findIndex((e) => e.date === req.params.date);
  if (i >= 0) list[i] = entry;
  else list.push(entry);
  return entry;
});
route('DELETE', '/api/wellness/:date', (req) => {
  state.wellnessEntries = wellnessEntries().filter((e) => e.date !== req.params.date);
  return null;
});
// ---- End wellness ------------------------------------------------------------------
route('GET', '/api/races', (req) => {
  const q = (req.query.get('q') ?? '').toLowerCase();
  const content = state.races.filter((r) => !q || r.title.toLowerCase().includes(q));
  return pagedModel(content);
});
// Race-day briefing: course summary per discipline, hourly forecast, zones and a gear list.
route('GET', '/api/races/:id/briefing', (req) => {
  const race = state.races.find((r) => r.id === req.params.id);
  if (!race) throw new HttpError(404, 'Race not found');
  const disciplines = { TRIATHLON: ['swim', 'bike', 'run'], RUNNING: ['run'], SWIMMING: ['swim'] }[
    race.sport
  ] ?? ['bike'];
  const dist = {
    swim: race.swimDistanceM ?? 1900,
    bike: race.bikeDistanceM ?? 90000,
    run: race.runDistanceM ?? 21100,
  };
  const date = race.scheduledDate ?? new Date().toISOString().slice(0, 10);
  return {
    race: { ...race, category: race.distanceCategory },
    courses: disciplines.map((d) => ({
      discipline: d,
      distanceM: dist[d],
      elevationGainM: d === 'swim' ? 0 : d === 'bike' ? 640 : 120,
      elevationLossM: d === 'swim' ? 0 : d === 'bike' ? 630 : 118,
      maxGradientPercent: d === 'swim' ? 0 : d === 'bike' ? 9.4 : 4.1,
      avgGradientPercent: d === 'swim' ? 0 : 0.8,
      keySegments:
        d === 'bike'
          ? [
              {
                startDistanceM: 32400,
                endDistanceM: 35100,
                gradientPercent: 7.2,
                elevationGainM: 190,
                label: 'Main climb',
              },
              {
                startDistanceM: 61800,
                endDistanceM: 63000,
                gradientPercent: 9.4,
                elevationGainM: 110,
                label: 'Steep ramp',
              },
            ]
          : [],
      start: { lat: 52.64, lon: 5.06 },
    })),
    targetZones: [
      {
        sportType: 'CYCLING',
        systemName: 'Coggan',
        referenceType: 'FTP',
        referenceName: 'FTP',
        referenceUnit: 'W',
        zones: [
          { label: 'Z1', low: 0, high: 55 },
          { label: 'Z2', low: 56, high: 75 },
          { label: 'Z3', low: 76, high: 90 },
          { label: 'Z4', low: 91, high: 105 },
          { label: 'Z5', low: 106, high: 120 },
        ],
      },
    ],
    weather: {
      latitude: 52.64,
      longitude: 5.06,
      timezone: 'Europe/Amsterdam',
      source: 'Open-Meteo',
      hourly: Array.from({ length: 24 }, (_, h) => ({
        time: `${date}T${String(h).padStart(2, '0')}:00`,
        temperatureC: 12 + Math.round(8 * Math.sin(((h - 6) / 24) * Math.PI)),
        precipitationMm: h >= 15 && h <= 17 ? 0.6 : 0,
        windSpeedKmh: 14 + (h % 5) * 2,
        windDirectionDeg: (250 + h * 3) % 360,
        weatherCode: h < 9 ? 2 : h >= 15 && h <= 17 ? 61 : 1,
      })),
    },
    gear: {
      groups: [
        { name: 'Swim', items: ['Wetsuit', 'Goggles (+ spare)', 'Swim cap', 'Anti-chafe'] },
        {
          name: 'Bike',
          items: ['Bike + race wheels', 'Helmet', 'Shoes', 'Bottles', 'Gels ×6', 'Repair kit'],
        },
        { name: 'Run', items: ['Shoes', 'Race belt', 'Cap', 'Gels ×3'] },
      ],
    },
    generatedAt: new Date().toISOString(),
  };
});
// "Fill in with AI" on a race just added: the caller created it, so the course files are theirs to add.
route('POST', '/api/races/:id/ai-complete', (req) => {
  const race = state.races.find((r) => r.id === req.params.id);
  if (!race) return notFound();
  return Object.assign(race, {
    createdBy: 'u-me',
    sport: 'RUNNING',
    scheduledDate: new Date(Date.now() + 120 * 864e5).toISOString().slice(0, 10),
    location: 'Namur',
    country: 'Belgium',
    distance: '10 km',
    runDistanceM: 10000,
  });
});
collection('/api/races', 'races');
// ---- Notation import (simplified: the real grammar lives in the backend) --------
const NOTATION_SPORTS = {
  BIKE: 'CYCLING',
  CYCLING: 'CYCLING',
  RUN: 'RUNNING',
  RUNNING: 'RUNNING',
  SWIM: 'SWIMMING',
  SWIMMING: 'SWIMMING',
  BRICK: 'BRICK',
};
const notationMinutes = (s) =>
  [...s.matchAll(/(\d+)\s*min/g)].reduce((n, m) => n + Number(m[1]), 0);
/** `SPORT | Title | TYPE | notation` → a preview; a line without minutes is an error. */
const notationWorkout = (spec, line, fallbackSport = 'CYCLING') => {
  const parts = spec.split('|').map((p) => p.trim());
  const sport = NOTATION_SPORTS[parts[0]?.toUpperCase()] ?? null;
  const fields = sport ? parts.slice(1) : parts;
  const notation = fields.at(-1) ?? '';
  const minutes = notationMinutes(notation);
  if (!minutes) return { error: { line, message: `Cannot read "${notation}"` } };
  const title = fields.length > 1 ? fields[0] : `Workout ${minutes}min`;
  return {
    workout: {
      line,
      title,
      sport: sport ?? fallbackSport,
      trainingType: 'MIXED',
      durationSeconds: minutes * 60,
      estimatedTss: Math.round(minutes * 0.8),
      existing: false,
    },
  };
};
const notationBatch = (text) => {
  const workouts = [];
  const errors = [];
  text.split('\n').forEach((raw, i) => {
    const l = raw.trim();
    if (!l || l.startsWith('#')) return;
    const r = notationWorkout(l, i + 1);
    r.error ? errors.push(r.error) : workouts.push(r.workout);
  });
  if (!workouts.length && !errors.length) errors.push({ line: 0, message: 'No workout found' });
  return { workouts, errors, valid: errors.length === 0 };
};
const notationPlan = (text) => {
  const lines = text.split('\n');
  const header = lines[0]?.trim() ?? '';
  const errors = header.toUpperCase().startsWith('PLAN ')
    ? []
    : [{ line: 1, message: 'The first line must be PLAN <title>' }];
  const workouts = [];
  let weeks = 0;
  lines.forEach((raw, i) => {
    const l = raw.trim();
    const alias = l.match(/^@(\w+)\s*=\s*(.+)$/);
    if (alias) {
      const r = notationWorkout(alias[2], i + 1);
      r.error ? errors.push(r.error) : workouts.push({ ...r.workout, key: alias[1] });
    }
    for (const w of l.matchAll(/^W(\d+)(?:-W(\d+))?/gi))
      weeks = Math.max(weeks, Number(w[2] ?? w[1]));
  });
  const title = header.slice(5).split('|')[0].trim();
  const valid = errors.length === 0 && workouts.length > 0 && weeks > 0;
  return {
    title,
    sport: 'CYCLING',
    description: null,
    durationWeeks: weeks,
    workouts,
    weeks: Array.from({ length: weeks }, (_, k) => ({
      weekNumber: k + 1,
      label: null,
      targetTss: null,
      estimatedTss: 0,
      days: [],
    })),
    errors,
    valid,
  };
};
const createNotationTrainings = (workouts) =>
  workouts.map((w, k) => {
    const t = {
      id: `t-notation-${Date.now()}-${k}`,
      title: w.title,
      sportType: w.sport,
      trainingType: w.trainingType,
      estimatedDurationSeconds: w.durationSeconds,
      estimatedTss: w.estimatedTss,
      blocks: [],
      createdAt: new Date().toISOString(),
    };
    state.trainings.unshift(t);
    return { id: t.id, title: t.title, sport: w.sport };
  });
const invalidNotation = (errors) => {
  const message = errors.map((e) => `Line ${e.line}: ${e.message}`).join('; ');
  throw new HttpError(400, message, 'NOTATION_INVALID');
};
route('POST', '/api/trainings/notation/parse', (req) => {
  const minutes = notationMinutes(req.body?.notation ?? '');
  return minutes
    ? {
        blocks: [
          { type: 'STEADY', durationSeconds: minutes * 60, intensityTarget: 75, label: 'Steady' },
        ],
        error: null,
      }
    : { blocks: [], error: { message: 'Cannot read this', position: 0 } };
});
route('POST', '/api/trainings/notation/batch/preview', (req) =>
  notationBatch(req.body?.text ?? ''),
);
route('POST', '/api/trainings/notation/batch', (req) => {
  const p = notationBatch(req.body?.text ?? '');
  return p.valid ? { trainings: createNotationTrainings(p.workouts) } : invalidNotation(p.errors);
});
route('POST', '/api/plans/notation/preview', (req) => notationPlan(req.body?.text ?? ''));
// "Create a workout with AI": a fixed workout; a description with "refuse" gets an answer instead.
route('POST', '/api/ai/action', (req) => {
  if (/refuse/i.test(req.body?.message ?? '')) {
    return { success: false, content: 'Which duration do you want?' };
  }
  if (req.body?.actionType === 'TRAINING_CREATION') {
    const text = 'BIKE | AI endurance | ENDURANCE | 10min W - 60min 65% - 10min C';
    createNotationTrainings(notationBatch(text).workouts);
  }
  return { success: true, content: 'Done' };
});
// "Generate a plan with AI": a fixed plan built from the answers (no model in the mock).
route('POST', '/api/plans/ai/generate', (req) => {
  const a = req.body ?? {};
  const sport = { CYCLING: 'BIKE', RUNNING: 'RUN', SWIMMING: 'SWIM', TRIATHLON: 'BRICK' }[a.sport];
  const day = (a.trainingDays ?? ['TUE'])[0];
  const text = [
    `PLAN AI ${a.goalType ?? 'GENERAL'} plan | ${sport ?? 'BIKE'} | start ${a.startDate}`,
    `@ou = ${sport === 'BRICK' ? 'BIKE | ' : ''}AI over-unders | THRESHOLD | 15min W - 3x(3x(2min 95% - 1min 105%)) r4min - 10min C`,
    'W1 Build',
    `  ${day} @ou`,
  ].join('\n');
  return {
    text,
    explanation: 'Mock plan: one varied key session.',
    preview: notationPlan(text),
    goalId: a.goalId ?? null,
  };
});
route('POST', '/api/plans/notation', (req) => {
  const p = notationPlan(req.body?.text ?? '');
  if (!p.valid) return invalidNotation(p.errors);
  const plan = {
    id: `plans-${Date.now()}`,
    title: p.title,
    sportType: p.sport,
    status: 'DRAFT',
    createdBy: state.user.id,
    startDate: null,
    athleteIds: [],
    durationWeeks: p.durationWeeks,
    goalRaceId: req.body?.goalId ?? undefined,
    weeks: p.weeks.map((w) => ({ weekNumber: w.weekNumber, days: [] })),
  };
  state.plans.push(plan);
  return {
    planId: plan.id,
    title: plan.title,
    sport: plan.sportType,
    durationWeeks: plan.durationWeeks,
    plannedWorkouts: 0,
    trainings: createNotationTrainings(p.workouts),
  };
});

route('GET', '/api/plans/active', () => null);
// The backend stamps new plans as DRAFT owned by the caller.
route('POST', '/api/plans', (req) => {
  const plan = {
    id: `plans-${Date.now()}`,
    status: 'DRAFT',
    createdBy: state.user.id,
    startDate: null,
    athleteIds: [],
    weeks: [],
    ...req.body,
  };
  state.plans.push(plan);
  return plan;
});
const planCount = (p) =>
  p.weeks.reduce((n, w) => n + w.days.reduce((m, d) => m + d.trainingIds.length, 0), 0);
route('GET', '/api/plans/:id/progress', (req) => {
  const p = state.plans.find((x) => x.id === req.params.id) ?? notFound();
  const total = planCount(p);
  return {
    planId: p.id,
    totalWorkouts: total,
    completedWorkouts: 0,
    skippedWorkouts: 0,
    pendingWorkouts: total,
    completionPercent: 0,
    currentWeek: 1,
  };
});
route('GET', '/api/plans/:id/analytics', () => null);
const setPlanStatus = (id, status, extra = {}) =>
  Object.assign(state.plans.find((x) => x.id === id) ?? notFound(), { status, ...extra });
route('POST', '/api/plans/:id/activate', (req) =>
  setPlanStatus(req.params.id, 'ACTIVE', { startDate: req.body?.startDate }),
);
route('POST', '/api/plans/:id/pause', (req) => setPlanStatus(req.params.id, 'PAUSED'));
route('POST', '/api/plans/:id/complete', (req) => setPlanStatus(req.params.id, 'COMPLETED'));
collection('/api/plans', 'plans');
route('GET', '/api/zones/my-zones', () => state.zones);
route('GET', '/api/zones/mine', () => state.zones);
route('GET', '/api/zones/coach', () => state.zones);
collection('/api/zones/coach', 'zones');
collection('/api/zones', 'zones');
collection('/api/groups', 'groups');

// AI assistants page (/oauth-clients): MCP clients holding a token, and the skill bundles.
// Connecting one: /oauth/authorize asks for its name, then gets the address to go back to.
route('GET', '/oauth/client-info', () => ({ clientName: 'Claude Desktop' }));
route('POST', '/oauth/authorize/consent', (req) => {
  state.oauthClients = [
    ...state.oauthClients.filter((c) => c.id !== 'oc-new'),
    {
      id: 'oc-new',
      clientName: 'Claude Desktop',
      clientIdPrefix: 'mcp_c0de',
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    },
  ];
  const back = new URL(req.body.redirect_uri);
  back.searchParams.set('code', 'mock-code');
  return { redirectUrl: back.toString() };
});
route('GET', '/api/oauth/clients', () => state.oauthClients);
route('DELETE', '/api/oauth/clients/:id', (req) => {
  state.oauthClients = state.oauthClients.filter((c) => c.id !== req.params.id);
  return null;
});
route('GET', '/api/skills', () => [
  {
    filename: 'koval-athlete',
    name: 'Koval athlete',
    description: 'Analyse a ride, check your form, plan a week, prep a race and set up zones.',
  },
  {
    filename: 'koval-coach',
    name: 'Koval coach',
    description:
      'Weekly review, athlete deep-dive, assign workouts, build plans and club sessions.',
  },
]);

route('GET', '/api/notifications', () => ({
  notifications: state.notifications,
  total: state.notifications.length,
  page: 0,
  size: 20,
}));
route('POST', '/api/notifications/read-all', () => {
  const marked = state.notifications.filter((n) => !n.read).length;
  state.notifications.forEach((n) => (n.read = true));
  return { marked };
});
route(
  'GET',
  '/api/notifications/preferences',
  () =>
    state.notificationPreferences ?? {
      workoutAssigned: true,
      workoutReminder: true,
      workoutCompletedCoach: false,
      clubSessionCreated: true,
      clubSessionCancelled: true,
      waitingListPromoted: true,
      planActivated: true,
      sessionImported: true,
    },
);
route('PUT', '/api/notifications/preferences', (req) => {
  state.notificationPreferences = req.body;
  return state.notificationPreferences;
});
route('DELETE', '/api/notifications/:id', (req) => {
  state.notifications = state.notifications.filter((n) => n.id !== req.params.id);
  return null;
});
route('PUT', '/api/notifications/time-zone', (req) => {
  state.user.timeZone = req.body.timeZone;
  return null;
});
route('POST', '/api/notifications/:id/read', (req) => {
  const n = state.notifications.find((x) => x.id === req.params.id);
  if (n) n.read = true;
  return null;
});
route('GET', '/api/notifications/unread-count', () => ({
  count: state.notifications.filter((n) => !n.read).length,
}));

route('GET', '/api/pacing/defaults', () => ({
  ftp: state.user.ftp,
  weightKg: state.user.weightKg,
  thresholdPaceSec: state.user.functionalThresholdPace,
  swimCssSec: state.user.criticalSwimSpeed,
}));
// Real plan from the backend's pacing engine (IRONMAN 70.3 Nice bike GPX, FTP 265 W, 70 kg, road + aero).
const basePacingPlan = JSON.parse(
  readFileSync(new URL('./pacing-plan-nice-70.3-bike.json', import.meta.url), 'utf8'),
);
// Per-section head (+) / tail (-) wind, as the backend returns when a wind direction is given.
const windySegments = (basePacingPlan.bikeSegments ?? []).map((s) => ({
  ...s,
  headwindKmh: Math.round(12 * Math.cos(s.startDistance / 15000) * 10) / 10,
}));
const windyLength = windySegments.reduce((sum, s) => sum + (s.endDistance - s.startDistance), 0);
const pacingPlan = {
  ...basePacingPlan,
  bikeSegments: windySegments,
  bikeSummary: basePacingPlan.bikeSummary && {
    ...basePacingPlan.bikeSummary,
    averageHeadwindKmh:
      Math.round(
        (windySegments.reduce(
          (sum, s) => sum + s.headwindKmh * (s.endDistance - s.startDistance),
          0,
        ) /
          (windyLength || 1)) *
          10,
      ) / 10,
  },
};
route('POST', '/api/pacing/generate', () => pacingPlan);
route('POST', '/api/pacing/generate-from-race', () => pacingPlan);
// ---- Pacing: context + saved plans (begin) ----
route('GET', '/api/pacing/context', (req) => ({
  fatigueResistance: 0.5,
  fatigueResistanceSource: 'DEFAULT',
  windSource: req.query.get('raceId') ? 'UNAVAILABLE' : 'NONE',
}));
const savedPacingPlans = [];
const pacingSummaryOnly = (p) => ({
  ...p,
  plan: {
    ...p.plan,
    bikeSegments: undefined,
    runSegments: undefined,
    bikeRouteCoordinates: undefined,
    runRouteCoordinates: undefined,
  },
});
const findSavedPacingPlan = (id) => savedPacingPlans.find((p) => p.id === id) ?? notFound();
route('GET', '/api/pacing/plans', () => savedPacingPlans.map(pacingSummaryOnly));
route('POST', '/api/pacing/plans', (req) => {
  const saved = {
    ...req.body,
    id: `pacing-plan-${savedPacingPlans.length + 1}`,
    createdAt: new Date().toISOString(),
  };
  savedPacingPlans.unshift(saved);
  return saved;
});
route('GET', '/api/pacing/plans/:id/export.csv', (req) =>
  Buffer.from(
    `discipline,start_km,end_km\n"BIKE",0.00,0.20\n# ${findSavedPacingPlan(req.params.id).label}\n`,
  ),
);
route('GET', '/api/pacing/plans/:id', (req) => findSavedPacingPlan(req.params.id));
route('DELETE', '/api/pacing/plans/:id', (req) => {
  savedPacingPlans.splice(savedPacingPlans.indexOf(findSavedPacingPlan(req.params.id)), 1);
  return null;
});
// ---- Pacing: context + saved plans (end) ----
route('GET', '/api/coach/athletes', () => state.athletes);
route('POST', '/api/coach/athletes/:id/groups', (req) => {
  const athlete = state.athletes.find((a) => a.id === req.params.id);
  if (!athlete) return notFound();
  athlete.groups = [...new Set([...(athlete.groups ?? []), req.body.group])];
  return athlete;
});
route('DELETE', '/api/coach/athletes/:id/groups/:name', (req) => {
  const athlete = state.athletes.find((a) => a.id === req.params.id);
  if (!athlete) return notFound();
  const name = decodeURIComponent(req.params.name);
  athlete.groups = (athlete.groups ?? []).filter((g) => g !== name);
  return athlete;
});
route('POST', '/api/coach/redeem-invite', (req) => {
  if (req.body?.code === 'EXPIRED') throw new HttpError(400, 'Invite code has expired');
  return { type: 'GROUP', message: 'Joined training group' };
});
// New codes last for one page load, like the rest of the mock's state.
route('GET', '/api/coach/invite-codes', () => state.inviteCodes ?? []);
route('POST', '/api/coach/invite-codes', (req) => {
  const code = {
    id: `ic-${Date.now()}`,
    code: 'KOVAL7X2',
    coachId: state.user.id,
    groupIds: req.body?.groups ?? [],
    maxUses: req.body?.maxUses ?? 0,
    currentUses: 0,
    active: true,
    createdAt: new Date().toISOString(),
  };
  state.inviteCodes = [code, ...(state.inviteCodes ?? [])];
  return code;
});
route('DELETE', '/api/coach/invite-codes/:id', (req) => {
  state.inviteCodes = (state.inviteCodes ?? []).map((c) =>
    c.id === req.params.id ? { ...c, active: false } : c,
  );
  return null;
});
route('GET', '/api/coach/compliance', (req) => {
  const weekStart = req.query.get('weekStart') ?? new Date().toISOString().slice(0, 10);
  const end = new Date(`${weekStart}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 6);
  return {
    weekStart,
    weekEnd: end.toISOString().slice(0, 10),
    athletes: state.athletes.map((a, i) => ({
      athleteId: a.id,
      displayName: a.displayName,
      profilePicture: null,
      planned: 4,
      plannedDurationSeconds: 4 * 3600,
      plannedTss: 240,
      completed: 3 - i,
      completedDurationSeconds: (3 - i) * 3600,
      completedTss: (3 - i) * 60,
      skipped: 0,
      missed: i,
      pending: 1,
      due: 3,
      compliancePercent: Math.round(((3 - i) * 100) / 3),
    })),
  };
});
route('POST', '/api/coach/schedule/copy-week', (req) => ({
  created: 2 * Math.max(1, req.body?.targetAthleteIds?.length ?? 1),
  skipped: 0,
  scheduledWorkoutIds: [],
}));
route('POST', '/api/coach/assign-group', () => []);
// Coach > Effectiveness tab: which workout families moved the athlete's power curve.
route('GET', '/api/training/effectiveness', (req) => {
  const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const family = (name, rank, sessionCount, totalTss, tssShare, wattsPer1000) => ({
    family: name,
    rank,
    sessionCount,
    totalTss,
    tssShare,
    totalDurationSeconds: sessionCount * 3600,
    avgIntensityFactor: 0.82,
    avgAlignment: 96,
    avgRpe: 6,
    estimatedWattsPer1000Tss: wattsPer1000,
  });
  return {
    athleteId: req.query.get('athleteId') ?? 'u-me',
    from: day(-90),
    to: day(0),
    splitDate: day(-45),
    sessionCount: 24,
    totalTss: 1680,
    firstHalfCurve: { 300: 340, 1200: 281, 3600: 252 },
    secondHalfCurve: { 300: 352, 1200: 290, 3600: 258 },
    curveGains: { 300: 12, 1200: 9, 3600: 6 },
    families: [
      family('SWEET_SPOT', 1, 8, 640, 0.38, 14.1),
      family('VO2MAX', 2, 4, 320, 0.19, 12.5),
      family('ENDURANCE', 3, 12, 720, 0.43, 6.2),
    ],
    summary: 'Sweet spot blocks brought the largest 20-minute gain for the load spent.',
  };
});
const coachNotes = () => (state.coachNotes ??= []);
route('GET', '/api/coach/athletes/:athleteId/notes', (req) =>
  coachNotes().filter((n) => n.athleteId === req.params.athleteId),
);
route('POST', '/api/coach/athletes/:athleteId/notes', (req) => {
  const now = new Date().toISOString();
  const note = {
    id: `note-${Date.now()}`,
    coachId: state.user.id,
    athleteId: req.params.athleteId,
    sessionId: req.body?.sessionId ?? null,
    body: req.body?.body ?? '',
    provenance: { source: 'WEB' },
    createdAt: now,
    updatedAt: now,
  };
  coachNotes().unshift(note);
  return note;
});
route('PUT', '/api/coach/notes/:id', (req) => {
  const note = coachNotes().find((n) => n.id === req.params.id);
  if (!note) notFound();
  return Object.assign(note, { body: req.body?.body, updatedAt: new Date().toISOString() });
});
route('DELETE', '/api/coach/notes/:id', (req) => {
  state.coachNotes = coachNotes().filter((n) => n.id !== req.params.id);
  return null;
});

function volume(groupBy, sessions = state.sessions) {
  const buckets = new Map();
  for (const s of sessions) {
    const d = new Date(s.completedAt);
    let key;
    if (groupBy === 'month') key = d.toISOString().slice(0, 7);
    else {
      // ISO week, same "YYYY-Www" key the backend emits.
      const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
      const week = Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400e3 + 1) / 7);
      key = `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
    }
    const b = buckets.get(key) ?? {
      period: key,
      totalTss: 0,
      totalDurationSeconds: 0,
      totalDistanceMeters: 0,
      sportTss: {},
      sportDurationSeconds: {},
      sportDistanceMeters: {},
    };
    b.totalTss += s.tss ?? 0;
    b.totalDurationSeconds += s.totalDurationSeconds;
    b.totalDistanceMeters += s.totalDistance ?? 0;
    b.sportTss[s.sportType] = (b.sportTss[s.sportType] ?? 0) + (s.tss ?? 0);
    b.sportDurationSeconds[s.sportType] =
      (b.sportDurationSeconds[s.sportType] ?? 0) + s.totalDurationSeconds;
    b.sportDistanceMeters[s.sportType] =
      (b.sportDistanceMeters[s.sportType] ?? 0) + (s.totalDistance ?? 0);
    buckets.set(key, b);
  }
  return [...buckets.values()].sort((a, b) => a.period.localeCompare(b.period));
}

// ---- Server --------------------------------------------------------------------
class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
function notFound() {
  throw new HttpError(404, 'Not found');
}

const unmatched = new Map();

/** Runs a handler; a coached athlete's session id (rich fixture) reads that athlete's sessions. */
function handleAs(pathname, r, request) {
  const athlete = state.rich ? athleteOfSession(state, pathname) : null;
  if (!athlete) return r.handler(request);
  const own = state.sessions;
  state.sessions = athlete.sessions;
  try {
    return r.handler(request);
  } finally {
    athlete.sessions = state.sessions;
    state.sessions = own;
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader(
    'Access-Control-Allow-Headers',
    req.headers['access-control-request-headers'] ?? '*',
  );
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }

  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname === '/__mock/unmatched') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(Object.fromEntries(unmatched), null, 2));
    return;
  }

  // SSE endpoints: keep the stream open, send nothing.
  if (url.pathname.endsWith('/stream')) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.write(': connected\n\n');
    return;
  }

  let raw = '';
  for await (const chunk of req) raw += chunk;
  let body = null;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = raw;
  }

  const r = routes.find((x) => x.method === req.method && x.regex.test(url.pathname));
  try {
    if (req.method === 'GET' && isMembersOnly(state, url.pathname)) {
      throw new HttpError(403, 'You must be an active member of this club', 'CLUB_NOT_A_MEMBER');
    }
    const special = state.rich
      ? richRoute(state, req.method, url.pathname, { query: url.searchParams, body }, { volume })
      : undefined;
    let result;
    if (special !== undefined) {
      result = special;
    } else if (r) {
      const m = url.pathname.match(r.regex);
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      const request = { params, query: url.searchParams, body, origin: req.headers.origin };
      result = await handleAs(url.pathname, r, request);
    } else {
      const key = `${req.method} ${url.pathname}`;
      unmatched.set(key, (unmatched.get(key) ?? 0) + 1);
      if (process.env.MOCK_API_VERBOSE) console.log(`[mock-api] unmatched ${key}`);
      result = req.method === 'GET' ? [] : (body ?? {});
    }
    if (result === null || result === undefined) {
      res.writeHead(204).end();
      return;
    }
    if (Buffer.isBuffer(result)) {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      res.end(result);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result));
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status, message: e.message, ...(e.code ? { code: e.code } : {}) }));
  }
});

server.listen(port, () => console.log(`[mock-api] listening on :${port}`));
