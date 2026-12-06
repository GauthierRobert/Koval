import { DistanceCategory, PageResponse, Race, RaceMapPin } from '../../../services/race.service';

/** Returns a new page with the race replaced in-place; same reference if not found. */
export function replaceRaceInPage(page: PageResponse<Race>, updated: Race): PageResponse<Race> {
  const idx = page.content.findIndex((r) => r.id === updated.id);
  if (idx === -1) return page;
  const content = [...page.content];
  content[idx] = updated;
  return { ...page, content };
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

export function formatKm(meters?: number): string {
  if (!meters) return '';
  return (meters / 1000).toFixed(1);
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

export interface RaceFilterCriteria {
  query: string;
  distances: ReadonlySet<DistanceCategory>;
  verified: VerifiedFilter;
  datePreset: DatePreset;
}

/** The race fields the filters read: shared by full races (list) and map pins. */
export type FilterableRace = Pick<
  Race,
  'title' | 'location' | 'country' | 'distance' | 'distanceCategory' | 'verified' | 'scheduledDate'
>;

export function applyRaceFilters<T extends FilterableRace>(
  races: T[],
  criteria: RaceFilterCriteria,
  now = new Date(),
): T[] {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const in12Months = new Date(today);
  in12Months.setMonth(in12Months.getMonth() + 12);
  const year = criteria.datePreset.startsWith('y') ? criteria.datePreset.slice(1) : null;

  return races.filter((r) => {
    if (criteria.distances.size > 0) {
      if (!r.distanceCategory || !criteria.distances.has(r.distanceCategory)) return false;
    }
    if (criteria.verified === 'verified' && !r.verified) return false;
    if (criteria.verified === 'community' && r.verified) return false;
    if (criteria.query) {
      const haystack = [r.title, r.location, r.country, r.distance].join(' ').toLowerCase();
      if (!haystack.includes(criteria.query)) return false;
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
export function activeFilterCount(c: Omit<RaceFilterCriteria, 'query'>): number {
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

/** Builds the "missing GPX" label for a race that can't be simulated yet. */
export function missingGpxDisciplines(race: Race): string[] {
  const missing: string[] = [];
  const sport = race.sport?.toUpperCase();
  if (
    sport === 'CYCLING' ||
    sport === 'TRIATHLON' ||
    !sport ||
    !['RUNNING', 'SWIMMING'].includes(sport)
  ) {
    if (!race.hasBikeGpx) missing.push('Bike');
  }
  if (sport === 'RUNNING' || sport === 'TRIATHLON') {
    if (!race.hasRunGpx) missing.push('Run');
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

/** Season-calendar order: the next race first; same day sorted by name. */
export function byDateThenTitle(a: Race, b: Race): number {
  return (
    (a.scheduledDate ?? '').localeCompare(b.scheduledDate ?? '') ||
    (a.title ?? '').localeCompare(b.title ?? '')
  );
}

/** Whether a race's sport is among the picked ones; nothing picked means every sport. */
export function matchesSports(sport: string | undefined, sports: ReadonlySet<string>): boolean {
  return sports.size === 0 || (!!sport && sports.has(sport.toUpperCase()));
}

/** Distance chips offered for the picked sports (every sport's when nothing is picked). */
export function distancePresetsFor(sports: ReadonlySet<string>): RacesDistancePreset[] {
  return Object.entries(DISTANCE_PRESETS_BY_SPORT)
    .filter(([sport]) => sports.size === 0 || sports.has(sport))
    .flatMap(([, presets]) => presets);
}

/** Map pins of the picked sports (every country) that pass the list filters. */
export function pinsForSports(
  pins: RaceMapPin[],
  sports: ReadonlySet<string>,
  criteria: RaceFilterCriteria,
  now = new Date(),
): RaceMapPin[] {
  return applyRaceFilters(
    pins.filter((p) => matchesSports(p.sport, sports)),
    criteria,
    now,
  );
}

/**
 * Whether the open race stays open: always when the list shows it, and also when it was picked on
 * the map (not on the browsed page) as long as its sport is shown. An empty list keeps whatever
 * is open.
 */
export function keepsSelection(
  list: Race[],
  open: Race | null,
  sports: ReadonlySet<string>,
): boolean {
  if (list.length === 0) return true;
  if (!open) return false;
  return list.some((r) => r.id === open.id) || matchesSports(open.sport, sports);
}
