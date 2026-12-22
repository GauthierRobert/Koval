/** Tabs of an open athlete, in display order: everyday ones first, analysis last. */
export const COACH_TABS = [
  { id: 'performance', labelKey: 'COACH_PAGE.TAB_OVERVIEW' },
  { id: 'history', labelKey: 'COACH_PAGE.TAB_SESSIONS' },
  { id: 'pmc', labelKey: 'COACH_PAGE.TAB_FITNESS' },
  { id: 'goals', labelKey: 'COACH_DASHBOARD.TAB_GOALS' },
  { id: 'plans', labelKey: 'COACH_DASHBOARD.TAB_PLANS' },
  { id: 'physiology', labelKey: 'COACH_PAGE.TAB_ZONES' },
  { id: 'notes', labelKey: 'COACH_DASHBOARD.TAB_NOTES' },
  { id: 'context', labelKey: 'COACH_DASHBOARD.TAB_CONTEXT' },
  { id: 'alignment', labelKey: 'COACH_DASHBOARD.TAB_ALIGNMENT' },
  { id: 'effectiveness', labelKey: 'COACH_DASHBOARD.TAB_EFFECTIVENESS' },
] as const satisfies ReadonlyArray<{ id: string; labelKey: string }>;

export type CoachTab = (typeof COACH_TABS)[number]['id'];

export const DEFAULT_COACH_TAB: CoachTab = 'performance';

/** A `?tab=` value, or the default tab when it is missing or unknown. */
export function toCoachTab(value: string | null | undefined): CoachTab {
  return COACH_TABS.some((t) => t.id === value) ? (value as CoachTab) : DEFAULT_COACH_TAB;
}
