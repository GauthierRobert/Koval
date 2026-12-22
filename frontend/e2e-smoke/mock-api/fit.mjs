/**
 * Minimal FIT encoder for the mock API: builds a synthetic activity (records only) so the
 * session-analysis page can be exercised with realistic time-series data — power, HR,
 * cadence, speed, distance, altitude and a GPS loop.
 *
 *   buildActivityFit({ sport: 'CYCLING' | 'RUNNING', startUnix, durationSec, movingSec, effort })
 *   activitySummary({ sport, durationSec, movingSec, effort, ftp })
 *
 * The file and the figures stored on the session (average power, heart rate, distance, load)
 * come from the same records, so the header of an activity agrees with its timeline.
 * `effort` makes activities differ: `level` scales the intensity, `hrShift` moves the heart rate.
 */

const FIT_EPOCH_OFFSET = 631065600; // seconds between 1970-01-01 and 1989-12-31
const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401,
  0x5000, 0x9c01, 0x8801, 0x4400,
];

function crc16(bytes, crc = 0) {
  for (const byte of bytes) {
    let tmp = CRC_TABLE[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[byte & 0xf];
    tmp = CRC_TABLE[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[(byte >> 4) & 0xf];
  }
  return crc;
}

// Base types: [fit base type byte, size, writer]
const T = {
  enum: [0x00, 1, (b, o, v) => b.writeUInt8(v, o)],
  uint8: [0x02, 1, (b, o, v) => b.writeUInt8(v, o)],
  uint16: [0x84, 2, (b, o, v) => b.writeUInt16LE(v, o)],
  sint32: [0x85, 4, (b, o, v) => b.writeInt32LE(v, o)],
  uint32: [0x86, 4, (b, o, v) => b.writeUInt32LE(v, o)],
};

function definition(local, globalNum, fields) {
  const b = Buffer.alloc(6 + fields.length * 3);
  b.writeUInt8(0x40 | local, 0);
  b.writeUInt8(0, 1);
  b.writeUInt8(0, 2); // little endian
  b.writeUInt16LE(globalNum, 3);
  b.writeUInt8(fields.length, 5);
  fields.forEach(([num, type], i) => {
    b.writeUInt8(num, 6 + i * 3);
    b.writeUInt8(T[type][1], 7 + i * 3);
    b.writeUInt8(T[type][0], 8 + i * 3);
  });
  return b;
}

function data(local, fields, values) {
  const size = 1 + fields.reduce((s, [, type]) => s + T[type][1], 0);
  const b = Buffer.alloc(size);
  b.writeUInt8(local, 0);
  let o = 1;
  fields.forEach(([, type], i) => {
    T[type][2](b, o, values[i]);
    o += T[type][1];
  });
  return b;
}

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Target intensity (fraction of threshold) over time for a structured ride or run. */
function cyclingTarget(t, dur) {
  const warm = 900;
  if (t < warm) return 0.55 + (0.2 * t) / warm;
  const work = t - warm;
  const cycle = 17 * 60; // 12 min on, 5 min easy
  if (work < cycle * 3) return work % cycle < 12 * 60 ? 0.9 : 0.55;
  if (t > dur - 600) return 0.5;
  // Endurance block with two short sprints
  const k = Math.floor(t / 60);
  if (k % 11 === 0 && t % 60 < 12) return 2.4;
  return 0.68;
}

function runningTarget(t, dur) {
  if (t < 600) return 0.7 + (0.1 * t) / 600;
  if (t > dur - 420) return 0.72;
  const work = (t - 600) % 300; // 6 × (3 min fast / 2 min jog)
  return t - 600 < 1800 ? (work < 180 ? 1.05 : 0.72) : 0.82;
}

/** Smooth rolling terrain with one longer climb in the middle. */
function altitudeAt(dist, total) {
  const base = 120 + 18 * Math.sin(dist / 1400) + 9 * Math.sin(dist / 430);
  const mid = total * 0.55;
  const climbLen = Math.min(4500, total * 0.12);
  const into = dist - (mid - climbLen);
  if (into > 0 && into < climbLen) return base + (into / climbLen) * 260;
  if (into >= climbLen && into < climbLen * 1.6)
    return base + 260 * (1 - (into - climbLen) / (climbLen * 0.6));
  return base;
}

/** Rough distance of an activity, so the climb lands mid-ride and the route closes its loop. */
const estimatedDistance = (sport, durationSec) => durationSec * (sport === 'RUNNING' ? 3.3 : 8.8);

/**
 * One record per second of moving time. The seconds of `durationSec` that were not moving are one
 * stop after the first interval, left out of the records as a watch on auto-pause does.
 */
function* activityRecords({ sport = 'CYCLING', durationSec, movingSec = durationSec, effort }) {
  const { level = 1, hrShift = 0 } = effort ?? {};
  const rand = rng(durationSec);
  const isRun = sport === 'RUNNING';
  const ftp = 260;
  const thresholdSpeed = isRun ? 4.2 : 0; // m/s
  const stopAt = 30 * 60;
  const stopped = durationSec - movingSec;
  const estTotal = estimatedDistance(sport, durationSec);
  let dist = 0;
  let hr = 95;
  let intensity = 0.6;
  let prevAlt = altitudeAt(0, estTotal);

  for (let t = 0; t < movingSec; t++) {
    const target = level * (isRun ? runningTarget(t, movingSec) : cyclingTarget(t, movingSec));
    intensity += (target - intensity) * 0.35;
    const alt = altitudeAt(dist, estTotal);
    const grade = Math.max(-0.12, Math.min(0.12, (alt - prevAlt) / Math.max(1, isRun ? 3.3 : 8.8)));
    prevAlt = alt;

    let power = 0;
    let speed;
    let cadence;
    if (isRun) {
      speed = Math.max(1.5, thresholdSpeed * intensity * (1 - grade * 2.5) + (rand() - 0.5) * 0.15);
      cadence = Math.round(80 + intensity * 12 + (rand() - 0.5) * 3); // FIT stores half-steps
    } else {
      const climbBoost = grade > 0.03 ? 0.12 : 0;
      power = Math.max(0, Math.round(ftp * (intensity + climbBoost) + (rand() - 0.5) * 30));
      const coast = grade < -0.04 && rand() < 0.6;
      if (coast) power = 0;
      speed = Math.min(
        17,
        Math.max(3, 7.5 + (power - 180) / 40 - grade * 60 + (rand() - 0.5) * 0.6),
      );
      cadence = power === 0 ? 0 : Math.round(92 - grade * 180 + (rand() - 0.5) * 6);
    }

    // Heart rate lags effort and drifts upward over time (cardiac drift).
    const drift = (t / movingSec) * 7;
    const hrTarget = 92 + hrShift + Math.min(1.6, intensity) * 85 + drift;
    hr += (hrTarget - hr) * 0.03;
    dist += speed;

    yield {
      t: t < stopAt ? t : t + stopped,
      dist,
      alt,
      hr: Math.round(Math.min(200, hr + (rand() - 0.5) * 2)),
      cadence: Math.max(0, Math.min(250, cadence)),
      speed,
      power,
    };
  }
}

const CURVE_SECONDS = [5, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600, 5400, 7200];

/** Best average of `values` over each duration that fits in the activity. */
function bestAverages(values) {
  const sums = [0];
  for (const v of values) sums.push(sums[sums.length - 1] + v);
  const curve = {};
  for (const d of CURVE_SECONDS) {
    let best = 0;
    for (let i = d; i < sums.length; i++) best = Math.max(best, sums[i] - sums[i - d]);
    if (d < sums.length) curve[d] = Math.round(best / d);
  }
  return curve;
}

/** Normalized power: fourth-power mean of the 30 s rolling average. */
function normalizedPower(power) {
  let window = 0;
  let sum = 0;
  power.forEach((p, i) => {
    window += p - (i >= 30 ? power[i - 30] : 0);
    sum += (window / Math.min(30, i + 1)) ** 4;
  });
  return (sum / power.length) ** 0.25;
}

const summaries = new Map();

/** What the backend would store for this activity from its file. */
export function activitySummary(activity) {
  const key = JSON.stringify(activity);
  if (!summaries.has(key)) summaries.set(key, summarise(activity));
  return { ...summaries.get(key) };
}

function summarise({ ftp, ...activity }) {
  const records = [...activityRecords(activity)];
  const mean = (field) => {
    const values = records.map((r) => r[field]).filter((v) => v > 0);
    return values.reduce((sum, v) => sum + v, 0) / values.length;
  };
  const distance = records[records.length - 1].dist;
  const isRun = activity.sport === 'RUNNING';
  const summary = {
    avgHR: Math.round(mean('hr')),
    avgCadence: Math.round(mean('cadence')) * (isRun ? 2 : 1),
    avgSpeed: +(distance / records.length).toFixed(2),
    totalDistance: Math.round(distance),
  };
  if (isRun) return summary;
  const power = records.map((r) => r.power);
  const np = normalizedPower(power);
  const intensity = np / ftp;
  return {
    ...summary,
    avgPower: Math.round(power.reduce((sum, p) => sum + p, 0) / power.length),
    normalizedPower: Math.round(np),
    intensityFactor: +intensity.toFixed(2),
    tss: Math.round((records.length / 36) * intensity ** 2),
    powerCurve: bestAverages(power),
  };
}

export function buildActivityFit({ startUnix, ...activity }) {
  const fileIdFields = [
    [0, 'enum'],
    [1, 'uint16'],
    [4, 'uint32'],
  ];
  const recordFields = [
    [253, 'uint32'], // timestamp
    [0, 'sint32'], // position_lat
    [1, 'sint32'], // position_long
    [2, 'uint16'], // altitude (scale 5, offset 500)
    [3, 'uint8'], // heart_rate
    [4, 'uint8'], // cadence
    [5, 'uint32'], // distance (scale 100)
    [6, 'uint16'], // speed (scale 1000)
    [7, 'uint16'], // power
  ];

  const chunks = [
    definition(0, 0, fileIdFields),
    data(0, fileIdFields, [4, 255, startUnix - FIT_EPOCH_OFFSET]),
    definition(1, 20, recordFields),
  ];

  const estTotal = estimatedDistance(activity.sport, activity.durationSec);
  const lat0 = 50.85;
  const lng0 = 4.35;
  const radiusM = estTotal / (2 * Math.PI);
  const semi = (deg) => Math.round((deg * 2 ** 31) / 180);

  for (const r of activityRecords(activity)) {
    const angle = (r.dist / estTotal) * 2 * Math.PI;
    const lat = lat0 + ((radiusM * Math.sin(angle)) / 111320) * 0.8;
    const lng =
      lng0 + (radiusM * (1 - Math.cos(angle))) / (111320 * Math.cos((lat0 * Math.PI) / 180));
    chunks.push(
      data(1, recordFields, [
        startUnix + r.t - FIT_EPOCH_OFFSET,
        semi(lat),
        semi(lng),
        Math.round((r.alt + 500) * 5),
        r.hr,
        r.cadence,
        Math.round(r.dist * 100),
        Math.round(r.speed * 1000),
        r.power,
      ]),
    );
  }

  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(14);
  header.writeUInt8(14, 0);
  header.writeUInt8(0x20, 1);
  header.writeUInt16LE(2132, 2);
  header.writeUInt32LE(body.length, 4);
  header.write('.FIT', 8, 'ascii');
  header.writeUInt16LE(crc16(header.subarray(0, 12)), 12);
  const crc = Buffer.alloc(2);
  crc.writeUInt16LE(crc16(body, crc16(header)), 0);
  return Buffer.concat([header, body, crc]);
}
