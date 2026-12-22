/** Router commands (and query) of the page a notification is about. */
export interface NotificationTarget {
  commands: string[];
  queryParams?: Record<string, string>;
}

/**
 * Where a notification leads, from the `type` and ids the backend sends with it; null when there
 * is nothing to open. Used by the notification panel and by the in-app toast; the push click in
 * scripts/set-env.js (custom-sw.js) follows the same routes.
 */
export function notificationTarget(
  type: string | null | undefined,
  data: Record<string, string> | null | undefined,
): NotificationTarget | null {
  const { sessionId, clubId, athleteId, planId, inviteCode } = data ?? {};
  switch (type ?? data?.['type']) {
    case 'SESSION_IMPORTED':
      return { commands: sessionId ? ['/history', sessionId] : ['/history'] };
    case 'WORKOUT_REMINDER':
      return { commands: ['/dashboard'] };
    case 'TRAINING_ASSIGNED':
      return { commands: ['/calendar'] };
    case 'PLAN_ACTIVATED':
      return { commands: planId ? ['/plans', planId] : ['/plans'] };
    case 'WORKOUT_COMPLETED':
    case 'WORKOUT_FEEDBACK':
      return { commands: ['/coach'], ...(athleteId ? { queryParams: { athleteId } } : {}) };
  }
  // The join page shows the invitation and asks before joining.
  if ((type ?? data?.['type']) === 'COACH_INVITE' && inviteCode) {
    return { commands: ['/join', inviteCode] };
  }
  if (!clubId) return null;
  const onFeed = (type ?? data?.['type'] ?? '').startsWith('CLUB_');
  return { commands: onFeed ? ['/clubs', clubId, 'feed'] : ['/clubs', clubId] };
}
