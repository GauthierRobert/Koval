// Running analytics fixtures: pace profile (best efforts, critical speed, predictions) and the
// aerobic trend, derived from the fixture runs so an empty account gets empty answers.

const DURATIONS = [30, 60, 120, 180, 300, 600, 720, 1200, 1800, 2700, 3600, 5400];
const day = (offset) => new Date(Date.now() + offset * 86400e3).toISOString().slice(0, 10);
const pace = (mps) => Math.round(1000 / mps);

/** Speeds near a critical speed curve (CS 4.0 m/s, D′ 180 m), flattened under a minute like real sprints, scaled by `factor`. */
function records(runs, factor) {
  return DURATIONS.map((t, i) => {
    const run = runs[i % runs.length];
    const speed = Math.round((4.0 + 180 / (t + 60)) * factor * 1000) / 1000;
    return {
      durationSeconds: t,
      speedMps: speed,
      paceSecondsPerKm: pace(speed),
      distanceMeters: Math.round(speed * t * 10) / 10,
      sessionId: run.id,
      sessionTitle: run.title,
      date: String(run.completedAt).slice(0, 10),
    };
  });
}

export function paceProfile(state, query) {
  const runs = state.sessions.filter((s) => s.sportType === 'RUNNING');
  const from = query.get('from');
  const to = query.get('to');
  if (!runs.length) {
    return {
      from, to, runCount: 0, period: [], allTime: [], criticalSpeed: null, predictions: [],
      thresholdPaceSecondsPerKm: state.user.functionalThresholdPace ?? null,
      suggestedThresholdPaceSecondsPerKm: null,
    };
  }
  // The period sits just under the all-time bests; its critical speed beats the fixture
  // threshold pace (4:10/km) so the suggestion shows.
  const period = records(runs, 1.03);
  const current = state.user.functionalThresholdPace ?? null;
  const csPace = pace(4.0 * 1.03);
  return {
    from,
    to,
    runCount: runs.length,
    period,
    allTime: records(runs, 1.05),
    criticalSpeed: {
      speedMps: 4.12, paceSecondsPerKm: csPace, dPrimeMeters: 175,
      durationsUsed: [180, 300, 600, 720, 1200], r2: 0.998,
    },
    predictions: [
      ['FIVE_K', 5000, 1243, 1200], ['TEN_K', 10000, 2608, 2700],
      ['HALF_MARATHON', 21097.5, 5813, 5400], ['MARATHON', 42195, 12140, 5400],
    ].map(([race, distanceMeters, timeSeconds, basis]) => ({
      race, distanceMeters, timeSeconds,
      paceSecondsPerKm: Math.round(timeSeconds / (distanceMeters / 1000)),
      basisDurationSeconds: basis, basisDistanceMeters: Math.round(basis * 3.9),
      basisDate: day(-9), confidence: race === 'MARATHON' ? 'MEDIUM' : 'HIGH',
    })),
    thresholdPaceSecondsPerKm: current,
    suggestedThresholdPaceSecondsPerKm: !current || csPace <= current * 0.98 ? csPace : null,
  };
}

export function aerobicTrend(state, query) {
  const from = query.get('from');
  const to = query.get('to');
  const has = state.sessions.some((s) => s.sportType === 'RUNNING');
  if (!has) {
    return { from, to, maxHeartRate: null, heartRateCeiling: null, runs: [], weeks: [],
      trend: null, typicalDecouplingPct: null };
  }
  const exclusions = [null, 'TOO_HARD', null, 'UNSTEADY', null, null, 'HILLY', null];
  const runs = [];
  for (let w = 11; w >= 0; w--) {
    for (let k = 0; k < 2; k++) {
      const i = runs.length;
      const exclusion = exclusions[i % exclusions.length];
      const efficiency = Math.round((1.22 + (11 - w) * 0.006 + (i % 3) * 0.01) * 1000) / 1000;
      runs.push({
        sessionId: `run-${i}`, title: k ? 'Long run' : 'Easy run', date: day(-w * 7 - k * 3 - 1),
        steadySeconds: 2700, distanceMeters: 9000, avgHeartRate: 142 - Math.round((11 - w) / 3),
        speedMps: 3.05, efficiency, decouplingPct: 3.5 - (11 - w) * 0.1,
        included: exclusion === null, exclusion,
      });
    }
  }
  const counted = runs.filter((r) => r.included);
  const weeks = [];
  for (const r of counted) {
    const d = new Date(r.date + 'T12:00:00');
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const weekStart = d.toISOString().slice(0, 10);
    const last = weeks[weeks.length - 1];
    if (last?.weekStart === weekStart) last.runs++;
    else weeks.push({ weekStart, efficiency: r.efficiency, decouplingPct: r.decouplingPct, runs: 1 });
  }
  return {
    from, to, maxHeartRate: 186, heartRateCeiling: 158, runs, weeks,
    trend: { startEfficiency: 1.225, endEfficiency: 1.29, changePct: 5.3, spanDays: 80, runs: counted.length },
    typicalDecouplingPct: 2.9,
  };
}
