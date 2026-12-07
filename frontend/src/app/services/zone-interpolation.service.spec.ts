import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { ZoneInterpolationService } from './zone-interpolation.service';
import { ZoneClassificationService } from './zone-classification.service';
import { FitRecord } from './metrics.service';
import { Zone } from './zone';

/** One record per second; `distance` is cumulative unless `withDistance` is false. */
function ride(powers: number[], speed = 10, withDistance = true): FitRecord[] {
  return powers.map((power, i) => ({
    timestamp: 1000 + i,
    power,
    heartRate: 140,
    cadence: 90,
    speed,
    distance: withDistance ? speed * i : 0,
  }));
}

const repeat = (value: number, n: number) => Array.from({ length: n }, () => value);

describe('ZoneInterpolationService', () => {
  let service: ZoneInterpolationService;
  let cycling: Zone[];
  let running: Zone[];

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ZoneInterpolationService);
    const cls = TestBed.inject(ZoneClassificationService);
    cycling = cls.defaultZonesBySport.CYCLING;
    running = cls.defaultZonesBySport.RUNNING;
  });

  it('returns no blocks for no records', () => {
    expect(service.computeZoneBlocks([], cycling, 200, 'CYCLING', 2)).toEqual([]);
  });

  it('produces one block with averages for a steady effort', () => {
    const [b, ...rest] = service.computeZoneBlocks(
      ride(repeat(100, 60)),
      cycling,
      200,
      'CYCLING',
      0,
    );
    expect(rest).toEqual([]);
    expect(b.zoneLabel).toBe('Z1');
    expect(b.avgPower).toBe(100);
    expect(b.avgPercent).toBe(50);
    expect(b.avgSpeed).toBe(36); // 10 m/s -> km/h
    expect(b.durationSeconds).toBe(59);
    expect(b.distanceMeters).toBe(590);
  });

  it('splits distinct efforts and makes block durations contiguous', () => {
    const blocks = service.computeZoneBlocks(
      ride([...repeat(130, 60), ...repeat(230, 60)]),
      cycling,
      200,
      'CYCLING',
      0,
    );
    expect(blocks.map((b) => b.zoneLabel)).toEqual(['Z2', 'Z5']);
    expect(blocks[0].durationSeconds).toBe(60); // up to the next block start
    expect(blocks[1].durationSeconds).toBe(59);
    expect(blocks[0].startIndex).toBe(0);
    expect(blocks[1].startIndex).toBe(60);
  });

  it('absorbs a short nearby-zone spike into the surrounding block', () => {
    const powers = [...repeat(130, 60), ...repeat(230, 60)];
    powers[30] = 180; // Z4 for two seconds inside Z2
    powers[31] = 180;
    const blocks = service.computeZoneBlocks(ride(powers), cycling, 200, 'CYCLING', 0);

    expect(blocks.map((b) => b.zoneLabel)).toEqual(['Z2', 'Z5']);
    expect(blocks[0].endIndex).toBe(59);
    expect(blocks[0].maxPower).toBe(180);
  });

  it('keeps a short spike that is too far (> 2 zones) from its neighbours', () => {
    const powers = repeat(130, 60);
    powers[30] = 310; // 155% FTP: Z7 (151%+) inside Z2
    powers[31] = 310;
    const blocks = service.computeZoneBlocks(ride(powers), cycling, 200, 'CYCLING', 0);
    expect(blocks.map((b) => b.zoneLabel)).toEqual(['Z2', 'Z7', 'Z2']);
  });

  it('keeps walking separate from running zones', () => {
    // Reference 4 m/s threshold speed; 1 m/s is below the 5 km/h walking cutoff.
    const records = [
      ...ride(repeat(0, 30), 1, false),
      // 3.2 m/s = 80% of threshold speed: running Z2 (76-85)
      ...ride(repeat(0, 30), 3.2, false).map((r) => ({ ...r, timestamp: r.timestamp + 30 })),
    ];
    const blocks = service.computeZoneBlocks(records, running, 4, 'RUNNING', 2);

    expect(blocks.map((b) => b.zoneLabel)).toEqual(['Walk', 'Z2']);
    expect(blocks[0].zoneIndex).toBe(-1);
  });

  it('integrates speed for distance when the FIT has no cumulative distance', () => {
    const [b] = service.computeZoneBlocks(
      ride(repeat(100, 11), 5, false),
      cycling,
      200,
      'CYCLING',
      0,
    );
    expect(b.distanceMeters).toBe(50); // 10 s at 5 m/s
  });
});
