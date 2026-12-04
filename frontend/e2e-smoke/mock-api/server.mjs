#!/usr/bin/env node
/**
 * Lightweight mock of the Koval backend for UI smoke tests and UX review.
 *
 * Serves realistic fixture data for the endpoints the main pages read, echoes
 * writes back, and answers anything else with an empty list. Every request that
 * has no explicit route is logged so missing fixtures are easy to spot.
 *
 *   node e2e-smoke/mock-api/server.mjs [--port 8080] [--empty] [--role COACH|ATHLETE]
 *
 * `--empty` serves a brand-new account (no workouts, sessions, clubs, ...) to
 * exercise empty states.
 */
import http from 'node:http';
import { buildFixtures } from './fixtures.mjs';
import { buildActivityFit } from './fit.mjs';

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const port = Number(argValue('--port', process.env.MOCK_API_PORT ?? 8080));
let state = buildFixtures({
  empty: args.includes('--empty'),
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
  state = buildFixtures({ empty: q.get('empty') === 'true', role: q.get('role') ?? 'COACH' });
  return { ok: true };
});

// ---- Auth ----------------------------------------------------------------------
route('GET', '/api/auth/me', () => state.user);
route('PUT', '/api/auth/me', (req) => Object.assign(state.user, req.body));
route('PATCH', '/api/auth/me', (req) => Object.assign(state.user, req.body));
route('PUT', '/api/auth/settings', (req) => Object.assign(state.user, req.body));
route('PATCH', '/api/auth/me/zone-reference', () => null);
route('POST', '/api/auth/cgu/accept', () => ({ ...state.user, needsCguAcceptance: false }));
route('POST', '/api/auth/onboarding', (req) => {
  Object.assign(state.user, req.body, { needsOnboarding: false });
  return { token: 'mock-token', user: state.user };
});
route('GET', '/api/auth/strava', () => ({ authUrl: 'about:blank' }));
route('GET', '/api/auth/google', () => ({ authUrl: 'about:blank' }));
route('GET', '/api/auth/polar', () => ({ authUrl: 'about:blank' }));
route('GET', '/api/auth/nolio', () => ({ authUrl: 'about:blank' }));
route('GET', '/api/auth/nolio/callback', () => ({ token: 'mock-token', user: state.user }));

// ---- Trainings -----------------------------------------------------------------
route('GET', '/api/trainings', () => state.trainings);
route('GET', '/api/trainings/received', () => state.received);
route('GET', '/api/trainings/tags', () => [...new Set(state.trainings.flatMap((t) => t.tags ?? []))]);
route('GET', '/api/trainings/:id', (req) => state.trainings.find((t) => t.id === req.params.id) ?? notFound());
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
  return sessions;
});
// Saving a session: like the backend, a re-upload (same finish time + duration) is a duplicate.
route('POST', '/api/sessions', (req) => {
  const b = req.body ?? {};
  const dup = state.sessions.find(
    (x) => b.completedAt && x.completedAt === b.completedAt && x.totalDurationSeconds === b.totalDurationSeconds,
  );
  if (dup) throw new HttpError(400, 'This activity is already in your history', 'SESSION_DUPLICATE');
  const saved = { id: `s-new-${state.sessions.length + 1}`, completedAt: b.completedAt ?? new Date().toISOString().slice(0, 19), ...b };
  state.sessions.unshift(saved);
  return saved;
});
route('POST', '/api/sessions/:id/fit', () => null);
// Stored FIT file: a synthetic activity matching the session's sport and duration.
route('GET', '/api/sessions/:id/fit', (req) => {
  const s = state.sessions.find((x) => x.id === req.params.id);
  if (!s?.fitFileId) notFound();
  return buildActivityFit({
    sport: s.sportType,
    startUnix: Math.round(new Date(s.completedAt).getTime() / 1000) - s.totalDurationSeconds,
    durationSec: s.totalDurationSeconds,
    seed: s.id.length * 97 + s.totalDurationSeconds,
  });
});
route('GET', '/api/sessions/window', () => ({
  sessions: state.sessions,
  windowStart: new Date(Date.now() - 56 * 86400e3).toISOString().slice(0, 10),
  windowEnd: new Date().toISOString().slice(0, 10),
  hasMore: false,
}));
route('GET', '/api/sessions/pmc', () => state.pmc);
route('GET', '/api/sessions/calendar', () => state.sessions);
route('GET', '/api/sessions/volume', (req) => volume(req.query.get('groupBy') ?? 'week'));
route('GET', '/api/sessions/power-curve', () => state.powerCurve);
route('GET', '/api/sessions/personal-records', () => state.powerCurve);
route('GET', '/api/sessions/:id/power-curve', () => state.powerCurve);
route('GET', '/api/sessions/:id/link-candidates', () => []);
route('GET', '/api/sessions/:id/race-candidates', () => []);
route('GET', '/api/sessions/:id/similar', () => []);
route('GET', '/api/sessions/:id/analyses', () => []);
route('GET', '/api/sessions/alignment/history', () => []);
route('GET', '/api/sessions/:id', (req) => state.sessions.find((s) => s.id === req.params.id) ?? notFound());
route('PATCH', '/api/sessions/:id', (req) => {
  const s = state.sessions.find((x) => x.id === req.params.id);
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
    ...req.body,
  };
  state.schedule.push(sw);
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
  if (sw) sw.scheduledDate = req.body.newDate ?? req.body.scheduledDate ?? sw.scheduledDate;
  return sw;
});
route('DELETE', '/api/schedule/:id', (req) => {
  state.schedule = state.schedule.filter((s) => s.id !== req.params.id);
  return null;
});

// ---- Generic collections (clubs, goals, races, plans, zones, groups, ...) -----
const collection = (base, key) => {
  route('GET', base, () => state[key]);
  route('GET', `${base}/:id`, (req) => state[key].find((x) => x.id === req.params.id) ?? notFound());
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
route('GET', '/api/clubs/my-roles', () => state.clubs.map((c) => ({ clubId: c.id, clubName: c.name, role: c.currentMemberRole })));
route('GET', '/api/clubs/:id/feed', () => ({ pinned: [], items: [], page: 0, hasMore: false }));
route('GET', '/api/clubs/:id/members', () => state.clubMembers);
route('GET', '/api/clubs/:id/invite-codes', (req) => [
  { id: 'ic-1', code: 'RIDE4K2X', clubId: req.params.id, active: true, currentUses: 3, maxUses: 0 },
]);
route('GET', '/api/clubs/:id/stats/weekly', () => null);
route('GET', '/api/clubs/:id/stats/extended', () => null);
// Spring `PagedModel` (VIA_DTO): totals are nested under `page`, as the real backend sends them.
const pagedModel = (content) => ({
  content,
  page: { size: 20, number: 0, totalElements: content.length, totalPages: 1 },
});
route('GET', '/api/races/browse', () => pagedModel(state.races));
route('GET', '/api/races/facets/sports', () =>
  [...new Set(state.races.map((r) => r.sport))].map((sport) => ({
    sport,
    raceCount: state.races.filter((r) => r.sport === sport).length,
    countryCount: 1,
  })),
);
route('GET', '/api/races/facets/countries', () =>
  [...new Set(state.races.map((r) => r.country))].map((country) => ({ country, raceCount: 1 })),
);
// Club sessions + gazette drafts (the composer links a recap to a session the member joined).
const dayOffset = (d, hour = 7) => {
  const t = new Date();
  t.setDate(t.getDate() + d);
  t.setHours(hour, 0, 0, 0);
  return t.toISOString().slice(0, 19);
};
route('GET', '/api/clubs/:id/sessions', (req) =>
  state.clubs.some((c) => c.id === req.params.id)
    ? [
        { id: 'cs-1', clubId: req.params.id, createdBy: 'u-coach', title: 'Saturday group ride', sport: 'CYCLING', scheduledAt: dayOffset(-3), participantIds: [state.user.id], createdAt: dayOffset(-10) },
        { id: 'cs-2', clubId: req.params.id, createdBy: 'u-coach', title: 'Track intervals', sport: 'RUNNING', scheduledAt: dayOffset(-2, 19), participantIds: ['u-other'], createdAt: dayOffset(-10) },
      ]
    : [],
);
const currentEdition = (clubId) => ({
  id: 'ge-1', clubId, editionNumber: 12, periodStart: dayOffset(-6, 0), periodEnd: dayOffset(2, 0), status: 'DRAFT',
  publishedAt: null, publishedByUserId: null, includedSections: [], statsSnapshot: null, leaderboardSnapshot: [],
  topSessions: [], mostActiveMembers: [], milestones: [], viewCount: 0, comments: [], hasPdf: false,
});
route('GET', '/api/clubs/:id/gazette/editions/current', (req) => currentEdition(req.params.id));
route('GET', '/api/clubs/:id/gazette/editions/current/posts/mine', () => []);
route('GET', '/api/clubs/:id/gazette/editions/drafts', (req) => [currentEdition(req.params.id)]);
route('GET', '/api/clubs/:id/gazette/editions/:editionId/posts', () => ({ posts: [], othersDraftCount: 0 }));
route('POST', '/api/clubs/:id/gazette/editions/:editionId/posts', (req) => ({ id: 'gp-new', ...req.body, photos: [] }));
// A published past edition members can read and comment on.
const publishedEdition = (clubId) => ({
  ...currentEdition(clubId),
  id: 'ge-pub', editionNumber: 11, status: 'PUBLISHED', periodStart: dayOffset(-13, 0), periodEnd: dayOffset(-6, 0),
  publishedAt: dayOffset(-5), hasPdf: true, comments: (state.gazetteComments ??= []),
});
route('GET', '/api/clubs/:id/gazette/editions', (req) => {
  const e = publishedEdition(req.params.id);
  return [{ id: e.id, editionNumber: e.editionNumber, periodStart: e.periodStart, periodEnd: e.periodEnd, status: e.status, publishedAt: e.publishedAt, hasPdf: true }];
});
route('GET', '/api/clubs/:id/gazette/editions/:editionId', (req) =>
  req.params.editionId === 'ge-pub' ? publishedEdition(req.params.id) : currentEdition(req.params.id),
);
route('POST', '/api/clubs/:id/gazette/editions/:editionId/read', () => null);
route('POST', '/api/clubs/:id/gazette/editions/:editionId/comments', (req) => {
  const c = { id: `gc-${Date.now()}`, userId: state.user.id, displayName: state.user.displayName, profilePicture: null, content: req.body.content, createdAt: new Date().toISOString().slice(0, 19) };
  (state.gazetteComments ??= []).push(c);
  return c;
});
route('GET', '/api/clubs/mine', () => state.clubs);
route('GET', '/api/clubs/public', () => state.publicClubs);
collection('/api/clubs', 'clubs');
collection('/api/goals', 'goals');
route('GET', '/api/races', (req) => {
  const q = (req.query.get('q') ?? '').toLowerCase();
  const content = state.races.filter((r) => !q || r.title.toLowerCase().includes(q));
  return pagedModel(content);
});
collection('/api/races', 'races');
route('GET', '/api/plans/active', () => null);
// The backend stamps new plans as DRAFT owned by the caller.
route('POST', '/api/plans', (req) => {
  const plan = { id: `plans-${Date.now()}`, status: 'DRAFT', createdBy: state.user.id, startDate: null, athleteIds: [], weeks: [], ...req.body };
  state.plans.push(plan);
  return plan;
});
const planCount = (p) => p.weeks.reduce((n, w) => n + w.days.reduce((m, d) => m + d.trainingIds.length, 0), 0);
route('GET', '/api/plans/:id/progress', (req) => {
  const p = state.plans.find((x) => x.id === req.params.id) ?? notFound();
  const total = planCount(p);
  return { planId: p.id, totalWorkouts: total, completedWorkouts: 0, skippedWorkouts: 0, pendingWorkouts: total, completionPercent: 0, currentWeek: 1 };
});
route('GET', '/api/plans/:id/analytics', () => null);
const setPlanStatus = (id, status, extra = {}) =>
  Object.assign(state.plans.find((x) => x.id === id) ?? notFound(), { status, ...extra });
route('POST', '/api/plans/:id/activate', (req) => setPlanStatus(req.params.id, 'ACTIVE', { startDate: req.body?.startDate }));
route('POST', '/api/plans/:id/pause', (req) => setPlanStatus(req.params.id, 'PAUSED'));
route('POST', '/api/plans/:id/complete', (req) => setPlanStatus(req.params.id, 'COMPLETED'));
collection('/api/plans', 'plans');
route('GET', '/api/zones/my-zones', () => state.zones);
route('GET', '/api/zones/mine', () => state.zones);
route('GET', '/api/zones/coach', () => state.zones);
collection('/api/zones', 'zones');
collection('/api/groups', 'groups');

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
route('POST', '/api/notifications/:id/read', (req) => {
  const n = state.notifications.find((x) => x.id === req.params.id);
  if (n) n.read = true;
  return null;
});
route('GET', '/api/notifications/unread-count', () => ({ count: state.notifications.filter((n) => !n.read).length }));

route('GET', '/api/pacing/defaults', () => ({
  ftp: state.user.ftp,
  weightKg: state.user.weightKg,
  thresholdPaceSec: state.user.functionalThresholdPace,
  swimCssSec: state.user.criticalSwimSpeed,
}));
route('GET', '/api/coach/athletes', () => state.athletes);
route('POST', '/api/coach/redeem-invite', (req) => {
  if (req.body?.code === 'EXPIRED') throw new HttpError(400, 'Invite code has expired');
  return { type: 'GROUP', message: 'Joined training group' };
});
route('GET', '/api/coach/invite-codes', () => []);

function volume(groupBy) {
  const buckets = new Map();
  for (const s of state.sessions) {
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
      period: key, totalTss: 0, totalDurationSeconds: 0, totalDistanceMeters: 0,
      sportTss: {}, sportDurationSeconds: {}, sportDistanceMeters: {},
    };
    b.totalTss += s.tss ?? 0;
    b.totalDurationSeconds += s.totalDurationSeconds;
    b.totalDistanceMeters += s.totalDistance ?? 0;
    b.sportTss[s.sportType] = (b.sportTss[s.sportType] ?? 0) + (s.tss ?? 0);
    b.sportDurationSeconds[s.sportType] = (b.sportDurationSeconds[s.sportType] ?? 0) + s.totalDurationSeconds;
    b.sportDistanceMeters[s.sportType] = (b.sportDistanceMeters[s.sportType] ?? 0) + (s.totalDistance ?? 0);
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

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] ?? '*');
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
    let result;
    if (r) {
      const m = url.pathname.match(r.regex);
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      result = await r.handler({ params, query: url.searchParams, body });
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
