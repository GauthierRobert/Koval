/** Tabs of the athlete detail panel, in display order. */
export const COACH_TABS = [
  { id: 'performance', labelKey: 'COACH_DASHBOARD.TAB_PERFORMANCE' },
  { id: 'physiology', labelKey: 'COACH_DASHBOARD.TAB_PHYSIOLOGY' },
  { id: 'history', labelKey: 'COACH_DASHBOARD.TAB_HISTORY' },
  { id: 'pmc', labelKey: 'COACH_DASHBOARD.TAB_PMC' },
  { id: 'goals', labelKey: 'COACH_DASHBOARD.TAB_GOALS' },
  { id: 'plans', labelKey: 'COACH_DASHBOARD.TAB_PLANS' },
  { id: 'context', labelKey: 'COACH_DASHBOARD.TAB_CONTEXT' },
  { id: 'alignment', labelKey: 'COACH_DASHBOARD.TAB_ALIGNMENT' },
  { id: 'effectiveness', labelKey: 'COACH_DASHBOARD.TAB_EFFECTIVENESS' },
  { id: 'notes', labelKey: 'COACH_DASHBOARD.TAB_NOTES' },
] as const;

export type CoachTab = (typeof COACH_TABS)[number]['id'];
