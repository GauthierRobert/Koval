export type ClubTabId =
  'feed' | 'sessions' | 'members' | 'stats' | 'leaderboard' | 'race-goals' | 'chat' | 'tests';

/**
 * Ordered by how often members reach for them: plan, follow, talk, then club admin.
 * Feed and gazette are hidden until further notice: /clubs/:id/feed and /clubs/:id/gazette
 * fall back to sessions.
 */
export const CLUB_TABS: ReadonlyArray<{ id: ClubTabId; label: string }> = [
  { id: 'sessions', label: 'CLUB_DETAIL.TAB_SESSIONS' },
  { id: 'chat', label: 'CLUB_DETAIL.TAB_CHAT' },
  { id: 'members', label: 'CLUB_DETAIL.TAB_MEMBERS' },
  { id: 'race-goals', label: 'CLUB_DETAIL.TAB_RACE_GOALS' },
  { id: 'tests', label: 'CLUB_DETAIL.TAB_TESTS' },
  { id: 'stats', label: 'CLUB_DETAIL.TAB_STATS' },
];

/** The tab a URL names, or sessions for an unknown or hidden one. */
export function parseClubTab(raw: string | null): ClubTabId {
  return CLUB_TABS.find((tab) => tab.id === raw)?.id ?? 'sessions';
}
