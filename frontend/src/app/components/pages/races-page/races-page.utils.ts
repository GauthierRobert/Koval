import { DistanceCategory, Race } from '../../../services/race.service';

/** Races by id: the entries of a later list win (full races over light map pins). */
export function mergeRaces(...lists: Race[][]): Race[] {
  const byId = new Map<string, Race>();
  for (const race of lists.flat()) byId.set(race.id, race);
  return [...byId.values()];
}

export interface RacesDistancePreset {
  value: DistanceCategory;
  /** i18n key of the display label (RACES.DISTANCE_<value>). */
  label: string;
}

const preset = (value: DistanceCategory): RacesDistancePreset => ({
  value,
  label: `RACES.DISTANCE_${value}`,
});

export const DISTANCE_PRESETS_BY_SPORT: Record<string, RacesDistancePreset[]> = {
  TRIATHLON: [
    preset('TRI_PROMO'),
    preset('TRI_SUPER_SPRINT'),
    preset('TRI_SPRINT'),
    preset('TRI_OLYMPIC'),
    preset('TRI_HALF'),
    preset('TRI_IRONMAN'),
    preset('TRI_ULTRA'),
    preset('TRI_AQUATHLON'),
    preset('TRI_DUATHLON'),
    preset('TRI_AQUABIKE'),
    preset('TRI_CROSS'),
  ],
  RUNNING: [
    preset('RUN_5K'),
    preset('RUN_10K'),
    preset('RUN_HALF_MARATHON'),
    preset('RUN_MARATHON'),
    preset('RUN_ULTRA'),
  ],
  CYCLING: [
    preset('BIKE_GRAN_FONDO'),
    preset('BIKE_MEDIO_FONDO'),
    preset('BIKE_TT'),
    preset('BIKE_ULTRA'),
  ],
  SWIMMING: [
    preset('SWIM_1500M'),
    preset('SWIM_5K'),
    preset('SWIM_10K'),
    preset('SWIM_MARATHON'),
    preset('SWIM_ULTRA'),
  ],
  OTHER: [],
};

export function daysUntil(iso?: string): number | null {
  if (!iso) return null;
  const target = new Date(iso + 'T00:00:00').getTime();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today.getTime()) / (1000 * 60 * 60 * 24));
}

/** i18n key saying when a race is, `days` from now (0 or more). */
export function countdownKey(days: number): string {
  return days === 0 ? 'RACES.TODAY' : days === 1 ? 'RACES.TOMORROW' : 'RACES.IN_DAYS';
}

export function totalDistanceKm(race: Race): string {
  const total =
    ((race.swimDistanceM ?? 0) + (race.bikeDistanceM ?? 0) + (race.runDistanceM ?? 0)) / 1000;
  return total > 0 ? total.toFixed(1) : '—';
}

export function getGpxDisciplines(race: Race): string[] {
  switch (race.sport?.toUpperCase()) {
    case 'TRIATHLON':
      return ['swim', 'bike', 'run'];
    case 'CYCLING':
      return ['bike'];
    case 'RUNNING':
      return ['run'];
    case 'SWIMMING':
      return ['swim'];
    default:
      return ['bike'];
  }
}

export function hasGpx(race: Race, discipline: string): boolean {
  switch (discipline) {
    case 'swim':
      return !!race.hasSwimGpx;
    case 'bike':
      return !!race.hasBikeGpx;
    case 'run':
      return !!race.hasRunGpx;
    default:
      return false;
  }
}

export function gpxCount(race: Race): number {
  return getGpxDisciplines(race).filter((d) => hasGpx(race, d)).length;
}

export function gpxTotal(race: Race): number {
  return getGpxDisciplines(race).length;
}

export function getDisciplineDistanceKm(race: Race, discipline: string): number | null {
  const m =
    discipline === 'swim'
      ? race.swimDistanceM
      : discipline === 'bike'
        ? race.bikeDistanceM
        : discipline === 'run'
          ? race.runDistanceM
          : null;
  return m ? m / 1000 : null;
}

export function getLoopCount(race: Race, discipline: string): number {
  switch (discipline) {
    case 'swim':
      return race.swimGpxLoops ?? 1;
    case 'bike':
      return race.bikeGpxLoops ?? 1;
    case 'run':
      return race.runGpxLoops ?? 1;
    default:
      return 1;
  }
}

export function canSimulate(race: Race): boolean {
  switch (race.sport?.toUpperCase()) {
    case 'CYCLING':
      return !!race.hasBikeGpx;
    case 'RUNNING':
      return !!race.hasRunGpx;
    case 'TRIATHLON':
      return !!race.hasBikeGpx && !!race.hasRunGpx;
    case 'SWIMMING':
      return true;
    default:
      return !!race.hasBikeGpx;
  }
}

/** `12m` = the next 12 months, `y2027` = calendar year 2027, `all` = every upcoming race. */
export type DatePreset = '12m' | 'all' | `y${number}`;
export type VerifiedFilter = 'all' | 'verified' | 'community';

/** Date presets offered in the filters: next 12 months, this year, next year, all upcoming. */
export function datePresets(today = new Date()): DatePreset[] {
  const y = today.getFullYear();
  return ['12m', `y${y}`, `y${y + 1}`, 'all'];
}

/** i18n key of a date preset, or '' for a calendar year (its label is the year itself). */
export function dateLabelKey(preset: DatePreset): string {
  if (preset === '12m') return 'RACES.FILTER_NEXT_12_MONTHS';
  if (preset === 'all') return 'RACES.FILTER_ALL_UPCOMING';
  return '';
}

export interface RaceFilterCriteria {
  /** Free text, matched without case or accents ("liege" finds Liège), word by word. */
  query: string;
  /** More words a race can be found by: its sport, distance and country as the user reads them. */
  keywords?: (race: Race) => string;
  /** Null shows every sport / every country. */
  sport?: string | null;
  country?: string | null;
  distances: ReadonlySet<DistanceCategory>;
  verified: VerifiedFilter;
  datePreset: DatePreset;
}

/** Lower case, without accents, for forgiving text search. */
export function searchable(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/**
 * Whether a text answers a search: it holds the whole phrase, or every word of it in any order
 * ("half marathon belgium"). Words match from their first letter; a number must match whole, so
 * "10 km" does not find 100 km.
 */
export function matchesSearch(text: string, query: string): boolean {
  const words = searchable(query).trim().split(/\s+/).filter(Boolean);
  const haystack = searchable(text);
  if (haystack.includes(words.join(' '))) return true;
  return words.every((word) => {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const end = /\d$/.test(word) ? '(?!\\d)' : '';
    return new RegExp(`(^|[^a-z0-9])${escaped}${end}`).test(haystack);
  });
}

export function applyRaceFilters(
  races: Race[],
  criteria: RaceFilterCriteria,
  now = new Date(),
): Race[] {
  const query = criteria.query.trim();
  const sport = criteria.sport?.toUpperCase();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const in12Months = new Date(today);
  in12Months.setMonth(in12Months.getMonth() + 12);
  const year = criteria.datePreset.startsWith('y') ? criteria.datePreset.slice(1) : null;

  return races.filter((r) => {
    if (sport && r.sport?.toUpperCase() !== sport) return false;
    if (criteria.country && r.country !== criteria.country) return false;
    if (criteria.distances.size > 0) {
      if (!r.distanceCategory || !criteria.distances.has(r.distanceCategory)) return false;
    }
    if (criteria.verified === 'verified' && !r.verified) return false;
    if (criteria.verified === 'community' && r.verified) return false;
    if (query) {
      const text = [r.title, r.location, r.country, r.distance, criteria.keywords?.(r)].join(' ');
      if (!matchesSearch(text, query)) return false;
    }
    if (!r.scheduledDate) return false;
    const t = new Date(r.scheduledDate + 'T00:00:00').getTime();
    if (criteria.datePreset === '12m') {
      if (t < today.getTime() || t > in12Months.getTime()) return false;
    } else if (criteria.datePreset === 'all') {
      if (t < today.getTime()) return false;
    } else if (year && r.scheduledDate.slice(0, 4) !== year) {
      return false;
    }
    return true;
  });
}

/** Number of filters set in the filter sheet (distance chips, non-default date, verification). */
export function activeFilterCount(
  c: Pick<RaceFilterCriteria, 'distances' | 'datePreset' | 'verified'>,
): number {
  return c.distances.size + (c.datePreset !== '12m' ? 1 : 0) + (c.verified !== 'all' ? 1 : 0);
}

/** Sport icon for a race sport (triathlon shows the multisport icon). */
export function raceSportIcon(
  sport?: string,
): 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK' | 'GYM' {
  switch (sport?.toUpperCase()) {
    case 'CYCLING':
      return 'CYCLING';
    case 'RUNNING':
      return 'RUNNING';
    case 'SWIMMING':
      return 'SWIMMING';
    case 'TRIATHLON':
      return 'BRICK';
    default:
      return 'GYM';
  }
}

/** Icon of a GPX discipline (swim / bike / run). */
export function disciplineIcon(discipline: string): 'CYCLING' | 'RUNNING' | 'SWIMMING' {
  return discipline === 'swim' ? 'SWIMMING' : discipline === 'run' ? 'RUNNING' : 'CYCLING';
}

/** Local-midnight date of a race, or null when it has none. */
export function raceDate(iso?: string): Date | null {
  if (!iso) return null;
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
  return isNaN(d.getTime()) ? null : d;
}

/** Disciplines whose course file is missing before the race can be simulated. */
export function missingGpxDisciplines(race: Race): string[] {
  const missing: string[] = [];
  const sport = race.sport?.toUpperCase();
  if (
    sport === 'CYCLING' ||
    sport === 'TRIATHLON' ||
    !sport ||
    !['RUNNING', 'SWIMMING'].includes(sport)
  ) {
    if (!race.hasBikeGpx) missing.push('bike');
  }
  if (sport === 'RUNNING' || sport === 'TRIATHLON') {
    if (!race.hasRunGpx) missing.push('run');
  }
  return missing;
}

/** Copies all the editable race fields into a plain object for two-way form binding. */
export function buildEditFormFromRace(r: Race): Partial<Race> {
  return {
    title: r.title,
    sport: r.sport,
    location: r.location ?? '',
    country: r.country ?? '',
    distance: r.distance ?? '',
    distanceCategory: r.distanceCategory,
    swimDistanceM: r.swimDistanceM,
    bikeDistanceM: r.bikeDistanceM,
    runDistanceM: r.runDistanceM,
    elevationGainM: r.elevationGainM,
    description: r.description ?? '',
    website: r.website ?? '',
    scheduledDate: r.scheduledDate ?? '',
  };
}

export type RaceFormProblem =
  'title' | 'website' | 'swimDistanceM' | 'bikeDistanceM' | 'runDistanceM' | 'elevationGainM';

const NUMBER_FIELDS = ['swimDistanceM', 'bikeDistanceM', 'runDistanceM', 'elevationGainM'] as const;

/** What has to be corrected before a race can be saved. */
export function checkRaceForm(form: Partial<Race>): ReadonlySet<RaceFormProblem> {
  const problems = new Set<RaceFormProblem>();
  if (!form.title?.trim()) problems.add('title');
  for (const field of NUMBER_FIELDS) {
    const value = form[field];
    if (value != null && (value < 0 || value > 1_000_000 || !Number.isInteger(value)))
      problems.add(field);
  }
  if (form.website?.trim() && !webAddress(form.website)) problems.add('website');
  return problems;
}

/** "www.race.be" as a full https address; null when it is empty or not a web address. */
export function webAddress(typed: string | undefined): string | null {
  const text = typed?.trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    const web = url.protocol === 'https:' || url.protocol === 'http:';
    return web && url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}

/** Season-calendar order: the next race first; same day sorted by name. */
export function byDateThenTitle(a: Race, b: Race): number {
  return (
    (a.scheduledDate ?? '').localeCompare(b.scheduledDate ?? '') ||
    (a.title ?? '').localeCompare(b.title ?? '')
  );
}

/** Races of one calendar month, for the list's month headings. */
export interface RaceMonth {
  /** `2027-05`. */
  key: string;
  date: Date;
  races: Race[];
}

/** Splits an already chronological list into months. */
export function groupByMonth(races: Race[]): RaceMonth[] {
  const months: RaceMonth[] = [];
  for (const race of races) {
    const key = (race.scheduledDate ?? '').slice(0, 7);
    const last = months.at(-1);
    if (last?.key === key) last.races.push(race);
    else months.push({ key, date: new Date(`${key}-01T00:00:00`), races: [race] });
  }
  return months;
}
