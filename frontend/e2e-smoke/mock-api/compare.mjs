/**
 * Session comparison fixtures: `/api/sessions/:id/similar` and `POST /api/sessions/compare`.
 * Same-sport only, like the backend. Values derive from each fixture session so they stay stable.
 */

function similarity(a, b) {
  const dur =
    Math.min(a.totalDurationSeconds, b.totalDurationSeconds) /
    Math.max(a.totalDurationSeconds, b.totalDurationSeconds);
  const tss = a.tss && b.tss ? Math.min(a.tss, b.tss) / Math.max(a.tss, b.tss) : 0.5;
  const title = a.title === b.title ? 1 : 0.4;
  return Math.round(100 * (0.4 * dur + 0.3 * tss + 0.3 * title));
}

export function similarSessions(state, id) {
  const seed = state.sessions.find((s) => s.id === id);
  if (!seed) return [];
  return state.sessions
    .filter((s) => s.id !== id && s.sportType === seed.sportType)
    .map((s) => ({
      id: s.id,
      title: s.title,
      sportType: s.sportType,
      completedAt: s.completedAt,
      totalDurationSeconds: s.totalDurationSeconds,
      tss: s.tss,
      intensityFactor: s.intensityFactor,
      normalizedPower: s.normalizedPower,
      avgPower: s.avgPower || null,
      totalDistance: s.totalDistance,
      similarityPercent: similarity(seed, s),
    }))
    .sort((a, b) => b.similarityPercent - a.similarityPercent)
    .slice(0, 50);
}

const BLOCKS = [
  { label: 'Warm-up', type: 'WARMUP', pct: 0.6, dur: 900 },
  { label: 'Interval 1', type: 'INTERVAL', pct: 1.05, dur: 480 },
  { label: 'Interval 2', type: 'INTERVAL', pct: 1.05, dur: 480 },
  { label: 'Interval 3', type: 'INTERVAL', pct: 1.05, dur: 480 },
  { label: 'Cool-down', type: 'COOLDOWN', pct: 0.5, dur: 600 },
];

function blockSummaries(s, i) {
  const base = s.avgPower || 0;
  return BLOCKS.map((b, k) => ({
    label: b.label,
    type: b.type,
    durationSeconds: b.dur,
    targetPower: Math.round(240 * b.pct),
    actualPower: base ? Math.round(base * b.pct * (1 + ((i + k) % 3) * 0.02)) : 0,
    actualCadence: s.avgCadence,
    actualHR: Math.round(s.avgHR * (0.85 + b.pct * 0.12)),
    distanceMeters: null,
  }));
}

/** Null when the ids do not name 2-4 sessions of one sport (the route answers 400). */
export function compareSessions(state, ids) {
  const sessions = ids.map((id) => state.sessions.find((s) => s.id === id)).filter(Boolean);
  if (sessions.length < 2 || new Set(sessions.map((s) => s.sportType)).size > 1) return null;
  const entries = sessions.map((s, i) => {
    const scale = s.avgPower ? s.avgPower / 210 : 0;
    const powerCurve = scale
      ? Object.fromEntries(
          Object.entries(state.powerCurve).map(([d, w]) => [d, Math.round(w * scale)]),
        )
      : {};
    return {
      id: s.id,
      title: s.title,
      completedAt: s.completedAt,
      totalDurationSeconds: s.totalDurationSeconds,
      tss: s.tss,
      intensityFactor: s.intensityFactor,
      normalizedPower: s.normalizedPower,
      avgPower: s.avgPower || null,
      avgHR: s.avgHR,
      avgCadence: s.avgCadence || null,
      avgSpeed: s.avgSpeed,
      totalDistance: s.totalDistance,
      rpe: s.rpe,
      blockSummaries: s.sportType === 'SWIMMING' ? [] : blockSummaries(s, i),
      powerCurve,
    };
  });
  const alignedBlocks = entries[0].blockSummaries.map((ref, k) => ({
    label: ref.label,
    type: ref.type,
    perSession: entries.map((e) => {
      const b = e.blockSummaries[k];
      return {
        sessionId: e.id,
        present: !!b,
        durationSeconds: b?.durationSeconds ?? 0,
        targetPower: b?.targetPower ?? 0,
        actualPower: b?.actualPower ?? 0,
        actualHR: b?.actualHR ?? 0,
        actualCadence: b?.actualCadence ?? 0,
      };
    }),
  }));
  return { sportType: sessions[0].sportType, sessions: entries, alignedBlocks, biggestDeltas: [] };
}
