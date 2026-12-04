import { describe, expect, it } from 'vitest';
import {
  CscDecoder,
  CyclingPowerDecoder,
  parseHeartRate,
  parseIndoorBikeData,
  RevolutionRateCalculator,
} from './bluetooth-parsers.util';

/** Builds a little-endian DataView from [value, byteSize, signed?] tuples. */
function packet(...fields: [number, 1 | 2 | 3 | 4, boolean?][]): DataView {
  const size = fields.reduce((n, [, s]) => n + s, 0);
  const view = new DataView(new ArrayBuffer(size));
  let o = 0;
  for (const [v, s, signed] of fields) {
    if (s === 1) view.setUint8(o, v);
    else if (s === 2) {
      if (signed) view.setInt16(o, v, true);
      else view.setUint16(o, v, true);
    } else if (s === 3) {
      view.setUint16(o, v & 0xffff, true);
      view.setUint8(o + 2, v >> 16);
    } else view.setUint32(o, v, true);
    o += s;
  }
  return view;
}

describe('parseIndoorBikeData', () => {
  it('reads speed, cadence and power when only those are present', () => {
    // flags: cadence (bit2) + power (bit6); bit0 clear → speed present
    const r = parseIndoorBikeData(packet([0x44, 2], [3050, 2], [180, 2], [250, 2, true]));
    expect(r).toEqual({ speed: 30.5, cadence: 90, power: 250 });
  });

  it('skips average speed, distance and resistance before power (common on real trainers)', () => {
    // bits: 1 avg speed, 2 cadence, 4 distance, 5 resistance, 6 power
    const flags = 0x02 | 0x04 | 0x10 | 0x20 | 0x40;
    const r = parseIndoorBikeData(
      packet([flags, 2], [2800, 2], [2700, 2], [170, 2], [12345, 3], [10, 2, true], [312, 2, true]),
    );
    expect(r).toEqual({ speed: 28, cadence: 85, power: 312 });
  });

  it('omits speed when the More Data flag is set and reads the trainer HR', () => {
    const flags = 0x01 | 0x40 | 0x0100 | 0x0200; // more data, power, energy, HR
    const r = parseIndoorBikeData(
      packet([flags, 2], [200, 2, true], [0, 2], [0, 2], [0, 1], [142, 1]),
    );
    expect(r).toEqual({ power: 200, heartRate: 142 });
  });

  it('reports a real zero power instead of keeping a stale value', () => {
    expect(parseIndoorBikeData(packet([0x40 | 0x01, 2], [0, 2, true]))).toEqual({ power: 0 });
  });

  it('drops fields cut off by a truncated packet', () => {
    expect(parseIndoorBikeData(packet([0x44, 2], [3000, 2], [160, 2]))).toEqual({
      speed: 30,
      cadence: 80,
    });
    expect(parseIndoorBikeData(packet([0x00, 1]))).toEqual({});
  });
});

describe('parseHeartRate', () => {
  it('reads 8- and 16-bit values', () => {
    expect(parseHeartRate(packet([0x00, 1], [72, 1]))).toEqual({ heartRate: 72 });
    expect(parseHeartRate(packet([0x01, 1], [301, 2]))).toEqual({ heartRate: 301 });
  });

  it('ignores readings without skin contact', () => {
    expect(parseHeartRate(packet([0x04, 1], [90, 1]))).toEqual({});
    expect(parseHeartRate(packet([0x06, 1], [90, 1]))).toEqual({ heartRate: 90 });
  });
});

describe('RevolutionRateCalculator', () => {
  it('computes rpm across counter wrap-around', () => {
    const calc = new RevolutionRateCalculator(0x10000);
    expect(calc.update({ revolutions: 65535, eventTime: 65000 }, 0)).toBeUndefined();
    // 1.5 revs in... 1 rev in 1024 ticks (1 s) across both wraps → 60 rpm
    expect(calc.update({ revolutions: 0, eventTime: (65000 + 1024) % 65536 }, 1000)).toBe(60);
  });

  it('holds the rate briefly when no new event arrives, then drops to zero', () => {
    const calc = new RevolutionRateCalculator(0x10000);
    calc.update({ revolutions: 10, eventTime: 0 }, 0);
    expect(calc.update({ revolutions: 11, eventTime: 683 }, 700)).toBeCloseTo(90, 0);
    expect(calc.update({ revolutions: 11, eventTime: 683 }, 2000)).toBeCloseTo(90, 0);
    expect(calc.update({ revolutions: 11, eventTime: 683 }, 4000)).toBe(0);
  });

  it('ignores impossible jumps (sensor reset)', () => {
    const calc = new RevolutionRateCalculator(0x10000);
    calc.update({ revolutions: 0, eventTime: 0 }, 0);
    calc.update({ revolutions: 1, eventTime: 1024 }, 1000);
    expect(calc.update({ revolutions: 500, eventTime: 2048 }, 2000)).toBe(60);
  });
});

describe('CscDecoder', () => {
  it('derives cadence from crank data and speed from wheel data', () => {
    const d = new CscDecoder(2.1);
    d.decode(packet([0x03, 1], [100, 4], [0, 2], [50, 2], [0, 2]), 0);
    // 2 wheel revs in 0.5 s → 240 rpm × 2.1 m → 30.24 km/h; 1 crank rev in 0.75 s → 80 rpm
    const r = d.decode(packet([0x03, 1], [102, 4], [512, 2], [51, 2], [768, 2]), 750);
    expect(r.cadence).toBe(80);
    expect(r.speed).toBeCloseTo(30.24, 2);
  });
});

describe('CyclingPowerDecoder', () => {
  it('reads power and crank cadence after optional fields', () => {
    const d = new CyclingPowerDecoder();
    const flags = 0x01 | 0x04 | 0x20; // balance, torque, crank data
    d.decode(packet([flags, 2], [210, 2, true], [50, 1], [0, 2], [10, 2], [0, 2]), 0);
    const r = d.decode(packet([flags, 2], [220, 2, true], [50, 1], [0, 2], [11, 2], [640, 2]), 700);
    expect(r).toEqual({ power: 220, cadence: 96 });
  });

  it('returns nothing for a malformed packet', () => {
    expect(new CyclingPowerDecoder().decode(packet([0, 2]), 0)).toEqual({});
  });
});
