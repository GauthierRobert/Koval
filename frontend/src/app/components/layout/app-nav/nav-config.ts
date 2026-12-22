/**
 * Single source of truth for the app's navigation.
 *
 * Consumed by the desktop sidebar, the mobile tab bar and the ⌘K command
 * palette so a destination only has to be declared once.
 */
export type NavIconName =
  | 'home'
  | 'calendar'
  | 'workout'
  | 'plan'
  | 'history'
  | 'target'
  | 'flag'
  | 'stopwatch'
  | 'sliders'
  | 'trending'
  | 'zap'
  | 'bike'
  | 'shoe'
  | 'bar-chart'
  | 'scatter'
  | 'trophy'
  | 'heart'
  | 'threshold'
  | 'users'
  | 'whistle'
  | 'tag'
  | 'zones'
  | 'compass'
  | 'sparkles'
  | 'settings'
  | 'link'
  | 'id-card'
  | 'bell'
  | 'logout'
  | 'sun'
  | 'moon'
  | 'search'
  | 'plus'
  | 'menu'
  | 'chevrons-left'
  | 'chevron-down'
  | 'globe'
  | 'more';

export type NavGroupId = 'main' | 'training' | 'analytics' | 'community' | 'coaching';

export interface NavItem {
  id: string;
  labelKey: string;
  route: string;
  icon: NavIconName;
  group: NavGroupId;
  /** Only shown to users with the COACH role. */
  coachOnly?: boolean;
  /** Extra words the command palette matches on (not translated, lowercase). */
  keywords?: string;
  /** Shorter label for the mobile tab bar. */
  shortLabelKey?: string;
}

export interface NavGroup {
  id: NavGroupId;
  /** Null for the ungrouped top section. */
  labelKey: string | null;
  coachOnly?: boolean;
}

/** In reading order. Coaching comes first for coaches: their athletes are their daily work. */
export const NAV_GROUPS: readonly NavGroup[] = [
  { id: 'main', labelKey: null },
  { id: 'coaching', labelKey: 'NAV.GROUP_COACHING', coachOnly: true },
  { id: 'training', labelKey: 'NAV.GROUP_TRAINING' },
  { id: 'analytics', labelKey: 'NAV.GROUP_ANALYTICS' },
  { id: 'community', labelKey: 'NAV.GROUP_COMMUNITY' },
];

export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: 'dashboard',
    labelKey: 'NAV.DASHBOARD',
    shortLabelKey: 'NAV.TAB_DASHBOARD',
    route: '/dashboard',
    icon: 'home',
    group: 'main',
    keywords: 'home today overview accueil stats statistics statistiques',
  },
  {
    id: 'calendar',
    labelKey: 'NAV.CALENDAR',
    route: '/calendar',
    icon: 'calendar',
    group: 'main',
    keywords: 'schedule week month agenda semaine mois',
  },

  {
    id: 'trainings',
    labelKey: 'NAV.WORKOUTS',
    route: '/trainings',
    icon: 'workout',
    group: 'training',
    keywords: 'library workouts sessions trainings',
  },
  {
    id: 'ride',
    labelKey: 'NAV.RIDE',
    route: '/active-session',
    icon: 'bike',
    group: 'training',
    keywords: 'home trainer free ride grandma smart trainer erg indoor velo',
  },
  {
    id: 'plans',
    labelKey: 'NAV.PLANS',
    route: '/plans',
    icon: 'plan',
    group: 'training',
    keywords: 'program block periodization',
  },
  {
    id: 'history',
    labelKey: 'NAV.HISTORY',
    route: '/history',
    icon: 'history',
    group: 'training',
    keywords:
      'activities completed fit import upload export csv download activites seances importer exporter',
  },
  {
    id: 'goals',
    labelKey: 'NAV.GOALS',
    route: '/goals',
    icon: 'target',
    group: 'training',
    keywords: 'objectives targets a race',
  },
  {
    id: 'races',
    labelKey: 'NAV.RACES',
    route: '/races',
    icon: 'flag',
    group: 'training',
    keywords: 'events catalog triathlon marathon courses',
  },
  {
    id: 'pacing',
    labelKey: 'NAV.PACING',
    route: '/pacing',
    icon: 'stopwatch',
    group: 'training',
    keywords: 'gpx strategy course',
  },

  {
    id: 'pmc',
    labelKey: 'NAV.PMC',
    route: '/pmc',
    icon: 'trending',
    group: 'analytics',
    keywords:
      'fitness fatigue form ctl atl tsb pmc race day ramp volume hours distance load intensity distribution polarized',
  },
  {
    id: 'power',
    labelKey: 'NAV.POWER',
    route: '/analytics/power',
    icon: 'zap',
    group: 'analytics',
    keywords: 'watts power curve best efforts mmp records personal bests pr cp fri',
  },
  {
    id: 'running',
    labelKey: 'NAV.RUNNING',
    route: '/analytics/running',
    icon: 'shoe',
    group: 'analytics',
    keywords:
      'run running pace critical speed threshold race prediction 5k 10k marathon aerobic efficiency decoupling',
  },
  {
    id: 'thresholds',
    labelKey: 'NAV.THRESHOLDS',
    route: '/thresholds',
    icon: 'threshold',
    group: 'analytics',
    keywords:
      'ftp threshold pace css weight zones physiology reference values vo2 critical power heart rate max lthr profile frequence cardiaque profil seuil poids natation',
  },

  {
    id: 'clubs',
    labelKey: 'NAV.CLUBS',
    route: '/clubs',
    icon: 'users',
    group: 'community',
    keywords: 'team group rides feed tests leaderboard members chat message discussion',
  },

  {
    id: 'coach',
    labelKey: 'NAV.ATHLETES',
    route: '/coach',
    icon: 'whistle',
    group: 'coaching',
    coachOnly: true,
    keywords: 'coach dashboard athletes',
  },
  {
    id: 'groups',
    labelKey: 'NAV.GROUPS',
    route: '/groups',
    icon: 'tag',
    group: 'coaching',
    coachOnly: true,
    keywords: 'tags invite codes',
  },
  {
    id: 'zones',
    labelKey: 'NAV.ZONES',
    route: '/zones',
    icon: 'zones',
    group: 'coaching',
    coachOnly: true,
    keywords: 'zone systems',
  },
  {
    id: 'coach-context',
    labelKey: 'NAV.COACH_CONTEXT',
    route: '/coach-context',
    icon: 'sliders',
    group: 'coaching',
    coachOnly: true,
    keywords: 'coaching philosophy',
  },
];

/**
 * Secondary destinations reached from the user menu (and the command palette)
 * rather than the sidebar, to keep the primary navigation short.
 */
export const ACCOUNT_ITEMS: readonly NavItem[] = [
  {
    id: 'context',
    labelKey: 'NAV.CONTEXT',
    route: '/context',
    icon: 'sliders',
    group: 'training',
    keywords: 'preferences availability ai context',
  },
  {
    id: 'ai-assistants',
    labelKey: 'NAV.AI_ASSISTANTS',
    route: '/oauth-clients',
    icon: 'sparkles',
    group: 'main',
    keywords: 'ai assistants mcp claude connector oauth',
  },
];

/**
 * Pages reached only from the command palette and from links inside other pages (the metric
 * explorer is linked from Form, Power and Running), to keep the sidebar short. The public
 * presentation (`/discover`) is for visitors: a signed-in user only finds it by searching, for
 * "help" too.
 */
export const PALETTE_ITEMS: readonly NavItem[] = [
  {
    id: 'discover',
    labelKey: 'NAV.DISCOVER',
    route: '/discover',
    icon: 'compass',
    group: 'community',
    keywords: 'features about tour help how guide aide comment decouvrir fonctions',
  },
  {
    id: 'explorer',
    labelKey: 'NAV.EXPLORER',
    route: '/analytics/explorer',
    icon: 'scatter',
    group: 'analytics',
    keywords:
      'explorer metrics chart scatter correlation trend distribution efficiency factor decoupling durability kj data custom',
  },
];

/**
 * Destinations pinned to the mobile bottom tab bar (the rest live behind "More"): what is done
 * from a phone every day. Athletes: today, the plan of the week, the workout library, what they
 * did. Coaches review their athletes instead of their own history.
 */
const ATHLETE_TAB_IDS: readonly string[] = ['dashboard', 'calendar', 'trainings', 'history'];
const COACH_TAB_IDS: readonly string[] = ['dashboard', 'calendar', 'coach', 'trainings'];

export function mobileTabs(isCoach: boolean): NavItem[] {
  const ids = isCoach ? COACH_TAB_IDS : ATHLETE_TAB_IDS;
  return ids.map((id) => NAV_ITEMS.find((i) => i.id === id)).filter((i): i is NavItem => !!i);
}

/** True when the page (or one below it) is the item's destination. */
export function isOnRoute(path: string, route: string): boolean {
  return path === route || path.startsWith(route + '/');
}

/** Sidebar destinations visible to the user. */
export function navItemsFor(isCoach: boolean): NavItem[] {
  return NAV_ITEMS.filter((i) => !i.coachOnly || isCoach);
}
