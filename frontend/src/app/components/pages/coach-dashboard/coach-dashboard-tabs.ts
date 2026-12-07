import { UiIconName } from '../../shared/icon/ui-icon.shapes';

/** Tabs of an open athlete, in display order: everyday ones first, analysis last. */
export const COACH_TABS = [
  { id: 'performance', labelKey: 'COACH_PAGE.TAB_OVERVIEW', icon: 'calendar' },
  { id: 'history', labelKey: 'COACH_PAGE.TAB_SESSIONS', icon: 'activity' },
  { id: 'pmc', labelKey: 'COACH_PAGE.TAB_FITNESS', icon: 'trending-up' },
  { id: 'goals', labelKey: 'COACH_DASHBOARD.TAB_GOALS', icon: 'flag' },
  { id: 'plans', labelKey: 'COACH_DASHBOARD.TAB_PLANS', icon: 'list' },
  { id: 'physiology', labelKey: 'COACH_PAGE.TAB_ZONES', icon: 'gauge' },
  { id: 'notes', labelKey: 'COACH_DASHBOARD.TAB_NOTES', icon: 'edit' },
  { id: 'context', labelKey: 'COACH_DASHBOARD.TAB_CONTEXT', icon: 'user' },
  { id: 'alignment', labelKey: 'COACH_DASHBOARD.TAB_ALIGNMENT', icon: 'columns' },
  { id: 'effectiveness', labelKey: 'COACH_DASHBOARD.TAB_EFFECTIVENESS', icon: 'bar-chart' },
] as const satisfies ReadonlyArray<{ id: string; labelKey: string; icon: UiIconName }>;

export type CoachTab = (typeof COACH_TABS)[number]['id'];

export const DEFAULT_COACH_TAB: CoachTab = 'performance';

/** A `?tab=` value, or the default tab when it is missing or unknown. */
export function toCoachTab(value: string | null | undefined): CoachTab {
  return COACH_TABS.some((t) => t.id === value) ? (value as CoachTab) : DEFAULT_COACH_TAB;
}
