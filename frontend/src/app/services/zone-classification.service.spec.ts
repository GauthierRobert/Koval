import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  blockColor,
  blockColorIntensity,
  intensityToColor,
  ZoneClassificationService,
  zoneColorAt,
} from './zone-classification.service';
import { WorkoutBlock } from '../models/training.model';
import { DEFAULT_ZONES_BY_SPORT, zoneTargetPercent } from './default-zones';
import { Zone, ZoneSystem } from './zone';
import { User } from '../models/user.model';

const block = (extra: Partial<WorkoutBlock>): WorkoutBlock =>
  ({ type: 'STEADY', label: 'b', ...extra }) as WorkoutBlock;

const PALETTE = ['#b2bec3', '#3498db', '#2ecc71', '#f1c40f', '#e67e22', '#e74c3c', '#c0392b'];

describe('intensityToColor', () => {
  it('clamps below the first and above the last stop', () => {
    expect(intensityToColor(-10)).toBe('#b2bec3');
    expect(intensityToColor(500)).toBe('#c0392b');
    expect(intensityToColor(50, 'SWIMMING')).toBe('#b2bec3');
  });

  it('gives each zone target its own color', () => {
    expect(intensityToColor(65)).toBe('#3498db');
    expect(intensityToColor(80, 'RUNNING')).toBe('#3498db');
    for (const sport of ['CYCLING', 'RUNNING', 'SWIMMING'] as const) {
      const colors = DEFAULT_ZONES_BY_SPORT[sport].map((z) =>
        intensityToColor(zoneTargetPercent(z), sport),
      );
      expect(colors).toEqual(PALETTE.slice(0, colors.length));
    }
  });

  it('interpolates linearly between stops', () => {
    // Halfway between #3498db (Z2, 65) and #2ecc71 (Z3, 83) for cycling.
    expect(intensityToColor(74)).toBe('#31b2a6');
  });
});

describe('zoneColorAt', () => {
  it('colors a block like its zone in the legend, from the first to the last percent of it', () => {
    // 90 % of FTP is still Z3, 91 % is Z4.
    expect([76, 83, 90].map((p) => zoneColorAt(p))).toEqual(Array(3).fill('#2ecc71'));
    expect(zoneColorAt(91)).toBe('#f1c40f');
    expect(zoneColorAt(55)).toBe('#b2bec3');
    expect(zoneColorAt(56)).toBe('#3498db');
    expect(zoneColorAt(130, 'RUNNING')).toBe('#e67e22');
  });
});

describe('blockColor', () => {
  it('uses no intensity for PAUSE / FREE / TRANSITION and the ramp mean for RAMP', () => {
    expect(blockColorIntensity(block({ type: 'FREE', intensityTarget: 80 }))).toBeNull();
    expect(blockColorIntensity(block({ type: 'RAMP', intensityStart: 50, intensityEnd: 90 }))).toBe(
      70,
    );
    expect(blockColorIntensity(block({ type: 'RAMP' }))).toBeNull();
    expect(blockColorIntensity(block({ type: 'RAMP', intensityEnd: 100 }))).toBe(50);
    expect(blockColorIntensity(block({}))).toBeNull();
  });

  it('colors transitions pink, intensity-less blocks neutral, others like their zone', () => {
    expect(blockColor(block({ type: 'TRANSITION' }))).toBe('#fd79a8');
    expect(blockColor(block({ type: 'PAUSE' }))).toBe('#636e72');
    expect(blockColor(block({ intensityTarget: 67 }))).toBe('#3498db');
    expect(blockColor(block({ intensityTarget: 90 }))).toBe('#2ecc71');
  });
});

describe('ZoneClassificationService', () => {
  let service: ZoneClassificationService;
  let cycling: Zone[];

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ZoneClassificationService);
    cycling = service.defaultZonesBySport.CYCLING;
  });

  describe('classifyZone', () => {
    it('puts a value in the last zone whose low it reaches: 90% FTP is Z3, 91% is Z4', () => {
      expect(service.classifyZone(89.9, cycling)).toBe(2);
      expect(service.classifyZone(90, cycling)).toBe(2);
      expect(service.classifyZone(90.5, cycling)).toBe(2);
      expect(service.classifyZone(91, cycling)).toBe(3);
      expect(service.classifyZone(0, cycling)).toBe(0);
    });

    it('includes the top zone ceiling and clamps above it', () => {
      expect(service.classifyZone(300, cycling)).toBe(6);
      expect(service.classifyZone(1000, cycling)).toBe(6);
    });

    it('keeps a value in a gap in the lower zone and below the first zone in the first', () => {
      const gappy: Zone[] = [
        { label: 'A', low: 0, high: 10 },
        { label: 'B', low: 20, high: 30 },
      ];
      expect(service.classifyZone(17, gappy)).toBe(0);
      expect(service.classifyZone(20, gappy)).toBe(1);
      expect(service.classifyZone(50, service.defaultZonesBySport.SWIMMING)).toBe(0);
    });

    it('has five running zones with an open-ended Z5', () => {
      const running = service.defaultZonesBySport.RUNNING;
      expect(running.map((z) => z.label)).toEqual(['Z1', 'Z2', 'Z3', 'Z4', 'Z5']);
      expect(service.classifyZone(130, running)).toBe(4);
    });
  });

  it('uses power for cycling and speed for run/swim when computing percent', () => {
    expect(service.recordPercent(250, 0, 'CYCLING', 250)).toBe(100);
    expect(service.recordPercent(999, 4, 'RUNNING', 5)).toBe(80);
  });

  it('classifies slow running as walking, but not slow cycling', () => {
    expect(service.classifyRecord(0, 1, 'RUNNING', 4, service.defaultZonesBySport.RUNNING)).toBe(
      service.WALKING_ZONE_INDEX,
    );
    expect(service.classifyRecord(100, 1, 'CYCLING', 200, cycling)).toBe(0);
    expect(service.classifyRecord(0, 4, 'RUNNING', 4, service.defaultZonesBySport.RUNNING)).toBe(3);
  });

  it('labels, describes and colors walking and regular zones', () => {
    const w = service.WALKING_ZONE_INDEX;
    expect(service.getZoneLabel(w, cycling)).toBe('Walk');
    expect(service.getZoneDescription(w, cycling)).toBe('Walking');
    expect(service.getZoneColor(w)).toBe(service.WALKING_COLOR);

    expect(service.getZoneLabel(3, cycling)).toBe('Z4');
    expect(service.getZoneLabel(9, cycling)).toBe('Z10');
    expect(service.getZoneDescription(9, cycling)).toBe('');
    expect(service.getZoneColor(99)).toBe('#c0392b');
  });

  it('never merges walking with a regular zone', () => {
    const w = service.WALKING_ZONE_INDEX;
    expect(service.zoneDistance(w, 0)).toBe(Infinity);
    expect(service.zoneDistance(w, w)).toBe(0);
    expect(service.zoneDistance(1, 4)).toBe(3);
  });

  describe('resolveZonesAndReference', () => {
    const custom: ZoneSystem = {
      id: 'custom',
      name: 'Custom',
      coachId: 'c',
      sportType: 'CYCLING',
      referenceType: 'FTP',
      zones: [{ label: 'Easy', low: 0, high: 100 }],
    };

    it('uses FTP for cycling and the selected custom system', () => {
      const r = service.resolveZonesAndReference('CYCLING', { ftp: 250 } as User, 'custom', [
        custom,
      ]);
      expect(r).toEqual({ zones: custom.zones, referenceValue: 250 });
    });

    it('falls back to default zones for an unknown selected id', () => {
      const r = service.resolveZonesAndReference('CYCLING', { ftp: 250 } as User, 'nope', [custom]);
      expect(r?.zones).toBe(cycling);
    });

    it('converts threshold pace and CSS into m/s', () => {
      expect(
        service.resolveZonesAndReference(
          'RUNNING',
          { functionalThresholdPace: 250 } as User,
          null,
          [],
        )?.referenceValue,
      ).toBe(4);
      expect(
        service.resolveZonesAndReference('SWIMMING', { criticalSwimSpeed: 100 } as User, null, [])
          ?.referenceValue,
      ).toBe(1);
    });

    it('returns null without a usable reference', () => {
      expect(service.resolveZonesAndReference('CYCLING', null, null, [])).toBeNull();
      expect(service.resolveZonesAndReference('CYCLING', { ftp: 0 } as User, null, [])).toBeNull();
      expect(service.resolveZonesAndReference('RUNNING', {} as User, null, [])).toBeNull();
    });
  });
});
