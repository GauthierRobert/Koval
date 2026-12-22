import { describe, expect, it } from 'vitest';
import { Race } from '../../../services/race.service';
import { countryName, placeName } from './country-name';
import {
  activeFilterCount,
  applyRaceFilters,
  byDateThenTitle,
  countdownKey,
  datePresets,
  groupByMonth,
  mergeRaces,
  RaceFilterCriteria,
  raceSportIcon,
  checkRaceForm,
  webAddress,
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
  it('filters on sport and country, or neither', () => {
    const races = [
      race('run-be', '2026-07-01', { sport: 'RUNNING', country: 'Belgium' }),
      race('run-fr', '2026-07-02', { sport: 'RUNNING', country: 'France' }),
      race('ride-be', '2026-07-03', { sport: 'CYCLING', country: 'Belgium' }),
    ];
    const shown = (c: Partial<RaceFilterCriteria>) =>
      ids(applyRaceFilters(races, criteria(c), NOW));
    expect(shown({ sport: null, country: null })).toEqual(['run-be', 'run-fr', 'ride-be']);
    expect(shown({ sport: 'RUNNING' })).toEqual(['run-be', 'run-fr']);
    expect(shown({ country: 'Belgium' })).toEqual(['run-be', 'ride-be']);
    expect(shown({ sport: 'RUNNING', country: 'Belgium' })).toEqual(['run-be']);
  });

  it('searches without accents or case', () => {
    const races = [race('lbl', '2026-07-01', { title: 'Liège–Bastogne–Liège' })];
    expect(ids(applyRaceFilters(races, criteria({ query: ' LIEGE ' }), NOW))).toEqual(['lbl']);
  });

  it('finds a race by several words in any order, with the words its row shows', () => {
    const races = [
      race('20k', '2026-07-01', { title: '20 km de Bruxelles', distance: '20 km' }),
      race('100k', '2026-07-02', { title: 'Ultra tour', distance: '120 km' }),
    ];
    const keywords = (r: Race) => (r.id === '20k' ? 'Course à pied Semi-marathon Belgique' : '');
    const found = (query: string) =>
      ids(applyRaceFilters(races, criteria({ query, keywords }), NOW));
    expect(found('semi belgique')).toEqual(['20k']);
    expect(found('bruxelles 20')).toEqual(['20k']);
    expect(found('km 20')).toEqual(['20k']);
    expect(found('semi france')).toEqual([]);
  });

  it('shows countries in the language of the reader, unknown ones as typed', () => {
    expect(countryName('Belgium', 'fr-FR')).toBe('Belgique');
    expect(countryName('Czech Republic', 'fr-FR')).toBe('Tchéquie');
    expect(countryName('Belgium', 'en-US')).toBe('Belgium');
    expect(countryName('Atlantis', 'fr-FR')).toBe('Atlantis');
    expect(placeName('Hoorn', 'Netherlands', 'fr-FR')).toBe('Hoorn, Pays-Bas');
    expect(placeName('Spa, Belgium', 'Belgium', 'fr-FR')).toBe('Spa, Belgium');
  });

  it('mergeRaces keeps one entry per race, the later list winning', () => {
    const pin = race('a', '2026-07-01');
    const full = race('a', '2026-07-01', { elevationGainM: 900 });
    expect(mergeRaces([pin, race('b', '2026-08-01')], [full])).toEqual([
      full,
      race('b', '2026-08-01'),
    ]);
  });

  it('groupByMonth splits a chronological list, years apart', () => {
    const months = groupByMonth([
      race('a', '2026-07-01'),
      race('b', '2026-07-20'),
      race('c', '2027-07-01'),
    ]);
    expect(months.map((m) => [m.key, ids(m.races)])).toEqual([
      ['2026-07', ['a', 'b']],
      ['2027-07', ['c']],
    ]);
  });

  it('countdownKey says today and tomorrow', () => {
    expect([0, 1, 2].map(countdownKey)).toEqual(['RACES.TODAY', 'RACES.TOMORROW', 'RACES.IN_DAYS']);
  });

  it('byDateThenTitle sorts chronologically, then by name', () => {
    const races = [
      { id: '1', title: 'B', sport: 'RUNNING', scheduledDate: '2027-05-01' },
      { id: '2', title: 'A', sport: 'RUNNING', scheduledDate: '2027-05-01' },
      { id: '3', title: 'C', sport: 'RUNNING', scheduledDate: '2027-03-01' },
    ] as Race[];
    expect([...races].sort(byDateThenTitle).map((r) => r.id)).toEqual(['3', '2', '1']);
  });
});

describe('checkRaceForm', () => {
  it('accepts a race with only a name, and a website without https', () => {
    expect(checkRaceForm({ title: 'Trail', website: 'www.trail.be' }).size).toBe(0);
    expect(webAddress('www.trail.be')).toBe('https://www.trail.be/');
  });

  it('refuses no name, a negative or half metre, and a website that is not one', () => {
    const problems = checkRaceForm({
      title: ' ',
      runDistanceM: -5,
      elevationGainM: 10.5,
      website: 'javascript:alert(1)',
    });
    expect([...problems].sort()).toEqual(['elevationGainM', 'runDistanceM', 'title', 'website']);
    expect(webAddress('trail')).toBeNull();
  });
});
