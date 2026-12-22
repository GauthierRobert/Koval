// Cross-session analytics fixtures: metric explorer, intensity distribution, critical power
// history and durability, derived from the fixture sessions so an empty account gets empty answers.

const DAY = 86400e3;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const monthKey = (t) => new Date(t).toISOString().slice(0, 7);
const rides = (state) => state.sessions.filter((s) => s.sportType === 'CYCLING' && s.avgPower > 0);

/** GET /api/analytics/explorer/sessions */
export function explorerSessions(state, query) {
  const sessions = state.sessions.map((s, i) => {
    const ride = s.sportType === 'CYCLING';
    const run = s.sportType === 'RUNNING';
    const np = s.normalizedPower ?? null;
    const metrics = {
      duration: s.totalDurationSeconds,
      distance: s.totalDistance,
      tss: s.tss,
      avgHeartRate: s.avgHR,
      maxHeartRate: s.avgHR + 25,
      avgSpeed: s.avgSpeed,
      ...(s.intensityFactor != null && { intensityFactor: s.intensityFactor }),
      ...(s.rpe != null && { rpe: s.rpe }),
      ...(ride && {
        avgPower: s.avgPower,
        normalizedPower: np,
        avgCadence: s.avgCadence,
        workKj: Math.round((s.avgPower * s.movingTimeSeconds) / 1000),
        variabilityIndex: np && s.avgPower ? +(np / s.avgPower).toFixed(2) : undefined,
        efficiencyFactor: np ? +(np / s.avgHR).toFixed(2) : undefined,
        decoupling: +(2 + (i % 5) * 0.9).toFixed(1),
        best5min: s.powerCurve?.[300],
        best20min: s.powerCurve?.[1200],
        best60min: s.powerCurve?.[3600],
        ...(s.movingTimeSeconds * s.avgPower >= 1_000_000 && {
          durability1000: +(3 + (i % 4)).toFixed(1),
        }),
      }),
      ...(run && {
        decoupling: +(3 + (i % 4) * 0.8).toFixed(1),
        runEfficiency: +((s.avgSpeed * 60) / s.avgHR).toFixed(2),
        paceVariability: 0.04 + (i % 3) * 0.01,
        climbPerKm: 6 + (i % 5),
      }),
    };
    for (const k of Object.keys(metrics)) if (metrics[k] == null) delete metrics[k];
    return {
      sessionId: s.id,
      completedAt: s.completedAt,
      sport: s.sportType,
      title: s.title,
      race: i === 3,
      metrics,
    };
  });
  sessions.sort((a, b) => String(a.completedAt).localeCompare(String(b.completedAt)));
  return {
    from: query.get('from'),
    to: query.get('to'),
    metrics: [...new Set(sessions.flatMap((s) => Object.keys(s.metrics)))],
    sessions,
    pendingRides: 0,
  };
}

const zones = (weekStart, z1, z2, z3, sessions) => {
  const total = z1 + z2 + z3;
  const s1 = z1 / total;
  const s3 = z3 / total;
  return {
    weekStart,
    z1Seconds: z1,
    z2Seconds: z2,
    z3Seconds: z3,
    sessions,
    model: total < 3600 ? null : s1 >= 0.75 && s3 > z2 / total ? 'POLARIZED' : 'PYRAMIDAL',
    polarizationIndex:
      total < 3600
        ? null
        : +Math.log10(((s1 * 100) / Math.max(1, (z2 / total) * 100)) * s3 * 100).toFixed(2),
  };
};

/** GET /api/analytics/intensity-distribution */
export function intensityDistribution(state, query) {
  const basis = query.get('basis') ?? 'POWER';
  const pool = basis === 'POWER' ? rides(state) : state.sessions;
  const byWeek = new Map();
  for (const s of pool) {
    const d = new Date(s.completedAt);
    const monday = iso(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY);
    const t = s.movingTimeSeconds;
    const w = byWeek.get(monday) ?? [0, 0, 0, 0];
    const hard = s.title.includes('3x12');
    byWeek.set(monday, [
      w[0] + t * (hard ? 0.6 : 0.85),
      w[1] + t * (hard ? 0.3 : 0.12),
      w[2] + t * (hard ? 0.1 : 0.03),
      w[3] + 1,
    ]);
  }
  const weeks = [...byWeek.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([wk, [z1, z2, z3, n]]) => zones(wk, Math.round(z1), Math.round(z2), Math.round(z3), n));
  const sum = (k) => weeks.reduce((a, w) => a + w[k], 0);
  return {
    from: query.get('from'),
    to: query.get('to'),
    basis,
    lowerBoundPct: basis === 'POWER' ? 75 : 89,
    upperBoundPct: 100,
    total: weeks.length
      ? zones(null, sum('z1Seconds'), sum('z2Seconds'), sum('z3Seconds'), sum('sessions'))
      : {
          weekStart: null,
          z1Seconds: 0,
          z2Seconds: 0,
          z3Seconds: 0,
          sessions: 0,
          model: null,
          polarizationIndex: null,
        },
    weeks,
    sessionsWithoutData: 0,
    sessionsWithoutThreshold: 0,
    pendingRides: 0,
  };
}

const monthsBetween = (query) => {
  const to = new Date(query.get('to') ?? Date.now());
  const from = new Date(query.get('from') ?? to.getTime() - 365 * DAY);
  const out = [];
  for (
    let d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
    d <= to;
    d.setUTCMonth(d.getUTCMonth() + 1)
  ) {
    out.push(monthKey(d.getTime()));
  }
  return out;
};

/** GET /api/analytics/power/critical-power */
export function criticalPowerHistory(state, query) {
  const has = rides(state).length > 0;
  const months = monthsBetween(query).map((month, i, all) => {
    const recent = all.length - i <= 3;
    const cp = has && recent ? 262 + (i - all.length + 3) * 4 : null;
    return {
      month,
      windowStart: `${month}-01`,
      windowEnd: `${month}-28`,
      cp,
      wPrimeKj: cp ? 18.5 + (i % 3) : null,
      best5min: cp ? cp + 55 : null,
      best10min: cp ? cp + 28 : null,
      best20min: cp ? cp + 14 : null,
      ftp: has ? (state.user.ftp ?? 250) : null,
      rides: has && recent ? 6 + (i % 4) : 0,
    };
  });
  return { from: query.get('from'), to: query.get('to'), windowDays: 90, months, pendingRides: 0 };
}

const level = (afterKj, b5, b20, rides, fresh) => ({
  afterKj,
  best5min: b5,
  best20min: b20,
  rides,
  drop5Pct:
    fresh && b5 && afterKj ? +(((fresh.best5min - b5) / fresh.best5min) * 100).toFixed(1) : null,
  drop20Pct:
    fresh && b20 && afterKj
      ? +(((fresh.best20min - b20) / fresh.best20min) * 100).toFixed(1)
      : null,
});

const levelsFor = (base, n) => {
  const fresh = level(0, base + 50, base, n, null);
  return [
    fresh,
    level(1000, base + 40, base - 8, Math.max(1, n - 2), fresh),
    level(2000, base + 22, base - 20, Math.max(1, n - 5), fresh),
    level(3000, null, null, 0, fresh),
  ];
};

/** GET /api/analytics/power/durability */
export function durability(state, query) {
  const n = rides(state).length;
  if (!n)
    return {
      from: query.get('from'),
      to: query.get('to'),
      levels: [],
      months: [],
      pendingRides: 0,
    };
  const months = monthsBetween(query)
    .slice(-3)
    .map((month, i) => ({ month, levels: levelsFor(270 + i * 3, 4) }));
  return {
    from: query.get('from'),
    to: query.get('to'),
    levels: levelsFor(276, n),
    months,
    pendingRides: 0,
  };
}
