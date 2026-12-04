import { describe, expect, it } from 'vitest';
import { Race } from '../../../services/race.service';
import {
  activeFilterCount,
  applyRaceFilters,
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
