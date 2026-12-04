/**
 * Minimal FIT encoder for the mock API: builds a synthetic activity (records only) so the
 * session-analysis page can be exercised with realistic time-series data — power, HR,
 * cadence, speed, distance, altitude and a GPS loop.
 *
 *   buildActivityFit({ sport: 'CYCLING' | 'RUNNING', startUnix, durationSec, seed })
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

export function buildActivityFit({ sport = 'CYCLING', startUnix, durationSec, seed = 1 }) {
  const rand = rng(seed);
  const isRun = sport === 'RUNNING';
  const ftp = 260;
  const thresholdSpeed = isRun ? 4.2 : 0; // m/s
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

  // Rough total distance so the climb lands mid-ride.
  const estTotal = durationSec * (isRun ? 3.3 : 8.8);
  const lat0 = 50.85;
  const lng0 = 4.35;
  const radiusM = estTotal / (2 * Math.PI);
  let dist = 0;
  let hr = 95;
  let effort = 0.6;
  let prevAlt = altitudeAt(0, estTotal);

  for (let t = 0; t < durationSec; t++) {
    const target = isRun ? runningTarget(t, durationSec) : cyclingTarget(t, durationSec);
    effort += (target - effort) * 0.35;
    const alt = altitudeAt(dist, estTotal);
    const grade = Math.max(-0.12, Math.min(0.12, (alt - prevAlt) / Math.max(1, isRun ? 3.3 : 8.8)));
    prevAlt = alt;

    let power = 0;
    let speed;
    let cadence;
    if (isRun) {
      speed = Math.max(1.5, thresholdSpeed * effort * (1 - grade * 2.5) + (rand() - 0.5) * 0.15);
      cadence = Math.round(80 + effort * 12 + (rand() - 0.5) * 3); // FIT stores half-steps
    } else {
      const climbBoost = grade > 0.03 ? 0.12 : 0;
      power = Math.max(0, Math.round(ftp * (effort + climbBoost) + (rand() - 0.5) * 30));
      const coast = grade < -0.04 && rand() < 0.6;
      if (coast) power = 0;
      speed = Math.min(
        17,
        Math.max(3, 7.5 + (power - 180) / 40 - grade * 60 + (rand() - 0.5) * 0.6),
      );
      cadence = power === 0 ? 0 : Math.round(92 - grade * 180 + (rand() - 0.5) * 6);
    }

    // Heart rate lags effort and drifts upward over time (cardiac drift).
    const drift = (t / durationSec) * 7;
    const hrTarget = 92 + Math.min(1.6, effort) * 85 + drift;
    hr += (hrTarget - hr) * 0.03;
    dist += speed;

    const angle = (dist / estTotal) * 2 * Math.PI;
    const lat = lat0 + ((radiusM * Math.sin(angle)) / 111320) * 0.8;
    const lng =
      lng0 + (radiusM * (1 - Math.cos(angle))) / (111320 * Math.cos((lat0 * Math.PI) / 180));
    const semi = (deg) => Math.round((deg * 2 ** 31) / 180);

    chunks.push(
      data(1, recordFields, [
        startUnix + t - FIT_EPOCH_OFFSET,
        semi(lat),
        semi(lng),
        Math.round((alt + 500) * 5),
        Math.round(Math.min(200, hr + (rand() - 0.5) * 2)),
        Math.max(0, Math.min(250, cadence)),
        Math.round(dist * 100),
        Math.round(speed * 1000),
        power,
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
