/**
 * What a club owner or coach changes, kept until the next reset: sessions, weekly series, members
 * and test results. The fixtures are rebuilt on every request (their dates follow the clock), so
 * the changes are stored apart, by id, and laid over them.
 */
import { registerClubPeople } from './club-people.mjs';
import {
  clubTestDetail,
  clubTestIterations,
  clubTestResults,
  clubTests,
} from './club-goals-tests.mjs';

const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const WEEKS_AHEAD = 4;
const pad = (n) => String(n).padStart(2, '0');
const localIso = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;

let lastId = 0;
const newId = (prefix) => `${prefix}-new-${++lastId}`;

const editsOf = (state) =>
  (state.clubEdits ??= {
    added: [],
    changed: {},
    removed: [],
    series: null,
    results: {},
    periods: {},
  });

/** The club's sessions with what was added, edited, cancelled or deleted since the reset. */
export function withClubEdits(state, clubId, sessions) {
  const { added, changed, removed } = editsOf(state);
  return [...sessions, ...added.filter((s) => s.clubId === clubId)]
    .filter((s) => !removed.includes(s.id))
    .map((s) => ({ ...s, ...changed[s.id] }));
}

const seriesOf = (state) =>
  (editsOf(state).series ??= state.clubs.some((c) => c.id === 'c-1')
    ? [
        {
          id: 'rt-1',
          clubId: 'c-1',
          createdBy: 'u-3',
          title: 'Evening recovery spin',
          sport: 'CYCLING',
          dayOfWeek: DAYS[new Date().getDay()],
          timeOfDay: '18:00:00',
          durationMinutes: 60,
          location: 'Bois de la Cambre',
          maxParticipants: 12,
          linkedTrainingId: 't-1',
          active: true,
          category: 'SCHEDULED',
          createdAt: '2026-09-01T10:00:00',
        },
      ]
    : []);

const linkedTrainings = (state, id) => {
  if (!id) return [];
  const training = state.trainings.find((t) => t.id === id);
  // `t-1` is the workout the fixture session links; it is not in the user's own library.
  return [{ trainingId: id, trainingTitle: training?.title ?? 'Z2 endurance 60min' }];
};

const instancesOf = (state, series) => {
  const [hours, minutes] = series.timeOfDay.split(':').map(Number);
  const first = new Date();
  first.setHours(hours, minutes, 0, 0);
  first.setDate(first.getDate() + ((DAYS.indexOf(series.dayOfWeek) - first.getDay() + 7) % 7));
  return Array.from({ length: WEEKS_AHEAD }, (_, week) => {
    const day = new Date(first);
    day.setDate(day.getDate() + 7 * week);
    return day;
  })
    .filter((day) => !series.endDate || localIso(day).slice(0, 10) <= series.endDate)
    .map((day) => ({
      ...series,
      id: newId('cs'),
      recurringTemplateId: series.id,
      scheduledAt: localIso(day),
      linkedTrainings: linkedTrainings(state, series.linkedTrainingId),
      participantIds: [],
    }));
};

const upcomingOf = (sessions, seriesId) =>
  sessions.filter(
    (s) => s.recurringTemplateId === seriesId && s.scheduledAt >= localIso(new Date()),
  );

/** Registered before the read-only club routes: the first match answers. */
export function registerClubWrites({ route, getState, clubSessionsFor, refuse }) {
  const change = (id, values) => {
    const { changed } = editsOf(getState());
    changed[id] = { ...changed[id], ...values };
  };
  const find = (clubId, id) => clubSessionsFor(clubId).find((s) => s.id === id);
  registerClubPeople({ route, getState, clubSessionsFor, changeSession: change, refuse });

  route('POST', '/api/clubs', ({ body }) => {
    const club = {
      ...body,
      id: newId('c'),
      memberCount: 1,
      currentMemberRole: 'OWNER',
      currentMembershipStatus: 'ACTIVE',
      membershipStatus: 'ACTIVE_OWNER',
      createdAt: localIso(new Date()),
    };
    getState().clubs.push(club);
    return club;
  });

  route('POST', '/api/clubs/:id/sessions', ({ params, body }) => {
    const state = getState();
    const session = {
      ...body,
      id: newId('cs'),
      clubId: params.id,
      createdBy: state.user.id,
      createdAt: localIso(new Date()),
      linkedTrainings: linkedTrainings(state, body.linkedTrainingId),
      participantIds: [],
    };
    editsOf(state).added.push(session);
    return session;
  });
  route('PUT', '/api/clubs/:id/sessions/:sessionId', ({ params, body }) => {
    // The linked workouts are another endpoint's business: editing leaves them.
    change(params.sessionId, body);
    return find(params.id, params.sessionId);
  });
  route('DELETE', '/api/clubs/:id/sessions/:sessionId', ({ params }) => {
    editsOf(getState()).removed.push(params.sessionId);
    return null;
  });

  route('PUT', '/api/clubs/:id/sessions/:sessionId/cancel', ({ params, body }) => {
    change(params.sessionId, { cancelled: true, cancellationReason: body?.reason ?? null });
    return null;
  });
  // Like the backend: the copy lands a week later, open to everyone again, outside the series.
  route('POST', '/api/clubs/:id/sessions/:sessionId/duplicate', ({ params }) => {
    const state = getState();
    const source = find(params.id, params.sessionId) ?? refuse(404, 'Session not found');
    const day = new Date(source.scheduledAt);
    day.setDate(day.getDate() + 7);
    const copy = {
      ...source,
      id: newId('cs'),
      createdBy: state.user.id,
      createdAt: localIso(new Date()),
      scheduledAt: localIso(day),
      participantIds: [],
      waitingList: [],
      cancelled: false,
      cancellationReason: null,
      recurringTemplateId: null,
    };
    editsOf(state).added.push(copy);
    return copy;
  });
  // One workout per club group (none = the whole club), as the backend does.
  route('PUT', '/api/clubs/:id/sessions/:sessionId/link-training', ({ params, body }) => {
    const state = getState();
    const session = find(params.id, params.sessionId) ?? refuse(404, 'Session not found');
    const training =
      state.trainings.find((t) => t.id === body?.trainingId) ?? refuse(404, 'Training not found');
    const clubGroupId = body.clubGroupId ?? undefined;
    const link = {
      clubGroupId,
      clubGroupName: (state.clubGroups ?? []).find((g) => g.id === clubGroupId)?.name,
      trainingId: training.id,
      trainingTitle: training.title,
      trainingDescription: training.description,
    };
    const others = (session.linkedTrainings ?? []).filter((l) => l.clubGroupId !== clubGroupId);
    change(params.sessionId, { linkedTrainings: [...others, link] });
    return find(params.id, params.sessionId);
  });
  route('PUT', '/api/clubs/:id/sessions/:sessionId/unlink-training', ({ params, body }) => {
    const session = find(params.id, params.sessionId) ?? refuse(404, 'Session not found');
    const clubGroupId = body?.clubGroupId ?? undefined;
    change(params.sessionId, {
      linkedTrainings: (session.linkedTrainings ?? []).filter((l) => l.clubGroupId !== clubGroupId),
    });
    return find(params.id, params.sessionId);
  });

  route('GET', '/api/clubs/:id/recurring-sessions', ({ params }) =>
    seriesOf(getState()).filter((s) => s.clubId === params.id && s.active),
  );
  route('POST', '/api/clubs/:id/recurring-sessions', ({ params, body }) => {
    const state = getState();
    const series = {
      ...body,
      id: newId('rt'),
      clubId: params.id,
      createdBy: state.user.id,
      createdAt: localIso(new Date()),
      active: true,
    };
    seriesOf(state).push(series);
    editsOf(state).added.push(...instancesOf(state, series));
    return series;
  });
  route('PUT', '/api/clubs/:id/recurring-sessions/:seriesId/with-instances', ({ params, body }) => {
    const state = getState();
    const series = Object.assign(
      seriesOf(state).find((s) => s.id === params.seriesId),
      body,
    );
    // Like the backend: sessions already planned keep their day, only the time moves.
    const { dayOfWeek: _day, timeOfDay, endDate: _end, ...shared } = body;
    for (const s of upcomingOf(clubSessionsFor(params.id), params.seriesId)) {
      change(s.id, {
        ...shared,
        scheduledAt: `${s.scheduledAt.slice(0, 11)}${timeOfDay.slice(0, 5)}:00`,
      });
    }
    return series;
  });
  route('PUT', '/api/clubs/:id/recurring-sessions/:seriesId/cancel-future', ({ params, body }) => {
    const upcoming = upcomingOf(clubSessionsFor(params.id), params.seriesId);
    for (const s of upcoming) {
      change(s.id, { cancelled: true, cancellationReason: body?.reason ?? null });
    }
    seriesOf(getState()).find((s) => s.id === params.seriesId).active = false;
    return { cancelledCount: upcoming.length };
  });
  route('DELETE', '/api/clubs/:id/recurring-sessions/:seriesId', ({ params }) => {
    const { removed } = editsOf(getState());
    removed.push(...upcomingOf(clubSessionsFor(params.id), params.seriesId).map((s) => s.id));
    editsOf(getState()).series = seriesOf(getState()).filter((s) => s.id !== params.seriesId);
    return null;
  });

  route('POST', '/api/clubs/:id/members/:membershipId/approve', ({ params }) => {
    const state = getState();
    const request = state.clubPending.find((m) => m.membershipId === params.membershipId);
    state.clubPending = state.clubPending.filter((m) => m !== request);
    if (request) state.clubMembers = [...state.clubMembers, request];
    return null;
  });
  route('DELETE', '/api/clubs/:id/members/:membershipId/reject', ({ params }) => {
    const state = getState();
    state.clubPending = state.clubPending.filter((m) => m.membershipId !== params.membershipId);
    return null;
  });
  route('PUT', '/api/clubs/:id/members/:membershipId/role', ({ params, body }) => {
    const state = getState();
    state.clubMembers = state.clubMembers.map((m) =>
      m.membershipId === params.membershipId ? { ...m, role: body.role } : m,
    );
    return null;
  });
  route('DELETE', '/api/clubs/:id/members/:membershipId', ({ params }) => {
    const state = getState();
    state.clubMembers = state.clubMembers.filter((m) => m.membershipId !== params.membershipId);
    return null;
  });

  registerTestWrites({ route, getState });
}

/** Two of the backend's presets (TestPresetCatalog). */
const PRESETS = [
  {
    id: 'ftp-20min',
    labelKey: 'CLUB_TESTS.PRESET_FTP_20MIN',
    descriptionKey: 'CLUB_TESTS.PRESET_FTP_20MIN_DESC',
    segments: [
      {
        id: 'bike20',
        order: 0,
        label: '20-min FTP test',
        sportType: 'CYCLING',
        durationSeconds: 1200,
        resultUnit: 'WATTS',
      },
    ],
    referenceUpdates: [
      {
        id: 'rule_ftp',
        target: 'FTP',
        label: 'FTP',
        unit: 'W',
        formulaExpression: '#round(#seg_bike20 * 0.95)',
        autoApply: true,
      },
    ],
  },
  {
    id: 'swim-css',
    labelKey: 'CLUB_TESTS.PRESET_SWIM_CSS',
    descriptionKey: 'CLUB_TESTS.PRESET_SWIM_CSS_DESC',
    segments: [200, 400].map((meters, order) => ({
      id: `swim${meters}`,
      order,
      label: `${meters}m swim`,
      sportType: 'SWIMMING',
      distanceMeters: meters,
      resultUnit: 'SECONDS',
    })),
    referenceUpdates: [
      {
        id: 'rule_css',
        target: 'CRITICAL_SWIM_SPEED',
        label: 'CSS (sec/100m)',
        unit: 's/100m',
        formulaExpression: '#secondsPer100m(#seg_swim400 - #seg_swim200, 200)',
        autoApply: true,
      },
    ],
  },
];

/** A test result per athlete and period: a second one replaces the first. */
function registerTestWrites({ route, getState }) {
  const base = '/api/clubs/:id/tests/:testId/iterations';
  // A test created here starts without a period, whatever the fixtures say about unknown ids.
  const isFixture = (testId) => clubTests().some((t) => t.id === testId);
  const periodsOf = (testId) => {
    const { periods } = editsOf(getState());
    return (periods[testId] ??= isFixture(testId) ? clubTestIterations(testId) : []);
  };
  const resultsOf = (testId, itId) => {
    const { results } = editsOf(getState());
    const isNew = !clubTestIterations(testId).some((it) => it.id === itId);
    return (results[itId] ??= isNew ? [] : clubTestResults(testId, itId));
  };
  const hasClubs = () => getState().clubs.length > 0;

  const testsOf = () => (editsOf(getState()).tests ??= hasClubs() ? clubTests() : []);
  route('GET', '/api/clubs/:id/tests/presets', () => PRESETS);
  route('GET', '/api/clubs/:id/tests', () => testsOf().filter((t) => !t.archived));
  route('POST', '/api/clubs/:id/tests', ({ params, body }) => {
    const test = {
      ...body,
      id: newId('t'),
      clubId: params.id,
      archived: false,
      segmentCount: body.segments?.length ?? 0,
      ruleCount: body.referenceUpdates?.length ?? 0,
      iterationCount: 0,
      createdAt: localIso(new Date()),
    };
    testsOf().unshift(test);
    return test;
  });
  // A test made or edited here is read back as it was saved.
  route('GET', '/api/clubs/:id/tests/:testId', ({ params }) => {
    const test = testsOf().find((t) => t.id === params.testId);
    return {
      ...(isFixture(params.testId)
        ? clubTestDetail(params.testId)
        : { segments: [], referenceUpdates: [] }),
      ...test,
    };
  });
  route('PUT', '/api/clubs/:id/tests/:testId', ({ params, body }) =>
    Object.assign(
      testsOf().find((t) => t.id === params.testId),
      body,
      { segmentCount: body.segments?.length ?? 0, ruleCount: body.referenceUpdates?.length ?? 0 },
    ),
  );
  route('POST', '/api/clubs/:id/tests/:testId/archive', ({ params }) => {
    const test = testsOf().find((t) => t.id === params.testId);
    return Object.assign(test, { archived: true });
  });

  route('GET', base, ({ params }) =>
    hasClubs()
      ? periodsOf(params.testId).map((it) => ({
          ...it,
          resultCount: editsOf(getState()).results[it.id]?.length ?? it.resultCount,
        }))
      : [],
  );
  route('POST', base, ({ params, body }) => {
    const periods = periodsOf(params.testId);
    if (body.closeCurrent) for (const it of periods) it.status = 'CLOSED';
    const { segments, referenceUpdates } = isFixture(params.testId)
      ? clubTestDetail(params.testId)
      : testsOf().find((t) => t.id === params.testId);
    const period = {
      id: newId('it'),
      testId: params.testId,
      clubId: params.id,
      label: body.label,
      startDate: body.startDate ?? localIso(new Date()).slice(0, 10),
      endDate: body.endDate,
      status: 'OPEN',
      createdAt: localIso(new Date()),
      segments,
      referenceUpdates,
      resultCount: 0,
    };
    periods.unshift(period);
    return period;
  });
  route('POST', `${base}/:itId/close`, ({ params }) =>
    Object.assign(
      periodsOf(params.testId).find((it) => it.id === params.itId),
      { status: 'CLOSED', closedAt: localIso(new Date()) },
    ),
  );
  route('GET', `${base}/:itId/results`, ({ params }) =>
    hasClubs() ? resultsOf(params.testId, params.itId) : [],
  );
  route('POST', `${base}/:itId/results`, ({ params, body }) => {
    const state = getState();
    const athleteId = body.athleteId ?? state.user.id;
    const member = state.clubMembers.find((m) => m.userId === athleteId);
    const watts = body.segmentResults?.['seg-1']?.value;
    const now = localIso(new Date());
    const result = {
      id: newId('res'),
      iterationId: params.itId,
      testId: params.testId,
      clubId: params.id,
      athleteId,
      athleteDisplayName: member?.displayName ?? state.user.displayName,
      athleteProfilePicture: null,
      segmentResults: body.segmentResults,
      computedReferences: watts ? { 'rule-1': Math.round(watts * 0.95) } : {},
      appliedUpdates: [],
      notes: body.notes,
      createdAt: now,
      updatedAt: now,
      recordedBy: state.user.id,
    };
    const all = [
      ...resultsOf(params.testId, params.itId).filter((r) => r.athleteId !== athleteId),
      result,
    ];
    if (watts) {
      all.sort((a, b) => b.segmentResults['seg-1'].value - a.segmentResults['seg-1'].value);
      all.forEach((r, i) => (r.rank = i + 1));
    }
    editsOf(state).results[params.itId] = all;
    return result;
  });
  route('POST', `${base}/:itId/results/:resultId/apply-references`, ({ params }) => {
    const state = getState();
    const result = resultsOf(params.testId, params.itId).find((r) => r.id === params.resultId);
    const newValue = result.computedReferences['rule-1'];
    result.appliedUpdates = [
      {
        ruleId: 'rule-1',
        target: 'FTP',
        previousValue: state.user.ftp,
        newValue,
        appliedAt: localIso(new Date()),
        appliedBy: state.user.id,
      },
    ];
    if (result.athleteId === state.user.id) state.user.ftp = newValue;
    return result;
  });
}
