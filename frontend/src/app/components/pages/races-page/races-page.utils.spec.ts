import { describe, expect, it } from 'vitest';
import { Race, RaceMapPin } from '../../../services/race.service';
import {
  activeFilterCount,
  applyRaceFilters,
  byDateThenTitle,
  keepsSelection,
  pinsForMap,
  datePresets,
  RaceFilterCriteria,
  raceSportIcon,
} from './races-page.utils';

const NOW = new Date(2026, 5, 15); // 15 June 2026

const race = (id: string, scheduledDate: string | undefined, extra: Partial<Race> = {}): Race =>
  ({ id, title: `Race ${id}`, scheduledDate, ...extra }) as Race;

const criteria = (c: Partial<RaceFilterCriteria> = {}): RaceFilterCriteria => ({
  query: '',
  distances: new Set(),
  verified: 'all',
  datePreset: '12m',
  ...c,
});

const ids = (races: Race[]) => races.map((r) => r.id);

describe('races-page utils', () => {
  const races = [
    race('past', '2026-06-01'),
    race('soon', '2026-07-01', { verified: true, distanceCategory: 'TRI_HALF', location: 'Nice' }),
    race('next-year', '2027-03-01'),
    race('far', '2028-01-01'),
    race('undated', undefined),
  ];

  it('keeps upcoming races of the next 12 months by default', () => {
    expect(ids(applyRaceFilters(races, criteria(), NOW))).toEqual(['soon', 'next-year']);
  });

  it('"all" keeps every upcoming race, never past or undated ones', () => {
    expect(ids(applyRaceFilters(races, criteria({ datePreset: 'all' }), NOW))).toEqual([
      'soon',
      'next-year',
      'far',
    ]);
  });

  it('year presets match the race year', () => {
    expect(ids(applyRaceFilters(races, criteria({ datePreset: 'y2026' }), NOW))).toEqual([
      'past',
      'soon',
    ]);
  });

  it('filters on verification, distance and text', () => {
    expect(ids(applyRaceFilters(races, criteria({ verified: 'verified' }), NOW))).toEqual(['soon']);
    expect(ids(applyRaceFilters(races, criteria({ verified: 'community' }), NOW))).toEqual([
      'next-year',
    ]);
    expect(
      ids(applyRaceFilters(races, criteria({ distances: new Set(['TRI_HALF']) }), NOW)),
    ).toEqual(['soon']);
    expect(ids(applyRaceFilters(races, criteria({ query: 'nice' }), NOW))).toEqual(['soon']);
  });

  it('offers this year and next as presets', () => {
    expect(datePresets(NOW)).toEqual(['12m', 'y2026', 'y2027', 'all']);
  });

  it('counts the filters set in the sheet', () => {
    expect(activeFilterCount({ distances: new Set(), datePreset: '12m', verified: 'all' })).toBe(0);
    expect(
      activeFilterCount({
        distances: new Set(['RUN_10K']),
        datePreset: 'all',
        verified: 'verified',
      }),
    ).toBe(3);
  });

  it('maps triathlon to the multisport icon', () => {
    expect(raceSportIcon('TRIATHLON')).toBe('BRICK');
    expect(raceSportIcon('running')).toBe('RUNNING');
    expect(raceSportIcon(undefined)).toBe('GYM');
  });
});

describe('map and list helpers', () => {
  const all = criteria({ datePreset: 'all' });
  const now = new Date('2027-01-10T12:00:00');
  const pin = (id: string, sport: string, scheduledDate: string): RaceMapPin => ({
    id,
    title: id,
    sport,
    scheduledDate,
    verified: true,
    latitude: 50,
    longitude: 4,
  });

  it('pinsForMap keeps upcoming pins of every sport', () => {
    const pins = [
      pin('run', 'RUNNING', '2027-04-04'),
      pin('bike', 'CYCLING', '2027-04-04'),
      pin('past', 'RUNNING', '2026-12-01'),
    ];
    expect(pinsForMap(pins, 'running', all, now).map((p) => p.id)).toEqual(['run', 'bike']);
    expect(pinsForMap(pins, null, all, now).map((p) => p.id)).toEqual(['run', 'bike']);
  });

  it('pinsForMap applies distance chips to the browsed sport only', () => {
    const pins = [
      { ...pin('marathon', 'RUNNING', '2027-04-04'), distanceCategory: 'RUN_MARATHON' },
      { ...pin('10k', 'RUNNING', '2027-04-04'), distanceCategory: 'RUN_10K' },
      pin('bike', 'CYCLING', '2027-04-04'),
    ] as RaceMapPin[];
    const marathons = criteria({
      datePreset: 'all',
      distances: new Set(['RUN_MARATHON'] as const),
    });
    expect(pinsForMap(pins, 'RUNNING', marathons, now).map((p) => p.id)).toEqual([
      'marathon',
      'bike',
    ]);
  });

  it('byDateThenTitle sorts chronologically, then by name', () => {
    const races = [
      { id: '1', title: 'B', sport: 'RUNNING', scheduledDate: '2027-05-01' },
      { id: '2', title: 'A', sport: 'RUNNING', scheduledDate: '2027-05-01' },
      { id: '3', title: 'C', sport: 'RUNNING', scheduledDate: '2027-03-01' },
    ] as Race[];
    expect([...races].sort(byDateThenTitle).map((r) => r.id)).toEqual(['3', '2', '1']);
  });

  it('keepsSelection keeps a race picked on the map while it matches the sport', () => {
    const listed = { id: 'a', title: 'A', sport: 'RUNNING' } as Race;
    const fromMap = { id: 'm', title: 'M', sport: 'RUNNING' } as Race;
    const otherSport = { id: 'o', title: 'O', sport: 'CYCLING' } as Race;
    expect(keepsSelection([listed], listed, 'RUNNING')).toBe(true);
    expect(keepsSelection([listed], fromMap, 'RUNNING')).toBe(true);
    expect(keepsSelection([listed], otherSport, 'RUNNING')).toBe(false);
    expect(keepsSelection([listed], null, 'RUNNING')).toBe(false);
    expect(keepsSelection([], null, 'RUNNING')).toBe(true);
  });
});
