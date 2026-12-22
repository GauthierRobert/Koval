import { SavedSession } from '../../../services/history.service';
import { storedSessionLoad } from '../../../services/training-math.util';
import { uiLocale } from '../../../utils/locale.util';
import type { SessionActionKind } from '../session-analysis/session-action-panel/session-action-panel.component';
import type { LinkChange } from './link-sessions-modal/link-sessions-modal.component';

/** Compact "40m" / "1h 10m" / "2h" duration used across the activity list. */
export function formatShortDuration(seconds: number | null | undefined): string {
  const total = Math.max(0, Math.round(seconds ?? 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return m ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

/** Short "Dec 2" date. */
export function formatShortDate(date: Date | string): string {
  return new Date(date).toLocaleDateString(uiLocale(), { month: 'short', day: 'numeric' });
}

/** "Tue, Dec 2" date of a list row: athletes look for "Tuesday's run". */
export function formatRowDate(date: Date | string): string {
  return new Date(date).toLocaleDateString(uiLocale(), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** Weekday + day for the list row date tile: { weekday: 'Tue', day: '2' }. */
export function dayTile(date: Date | string): { weekday: string; day: string } {
  const d = new Date(date);
  return {
    weekday: d.toLocaleDateString(uiLocale(), { weekday: 'short' }).replace('.', ''),
    day: String(d.getDate()),
  };
}

/** The backend-computed TSS (rounded); null when the backend could not derive one. */
export function sessionTss(session: SavedSession): number | null {
  return storedSessionLoad(session).tss;
}

/** Distance in km with one decimal under 100 km ("8.4 km"), null when not recorded. */
export function formatDistanceKm(meters: number | null | undefined): string | null {
  if (!meters || meters <= 0) return null;
  const km = meters / 1000;
  return km >= 100 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
}

const SPORT_COLORS: Record<string, string> = {
  CYCLING: 'var(--success-color)',
  RUNNING: 'var(--danger-color)',
  SWIMMING: 'var(--secondary-color)',
  BRICK: 'var(--accent-color)',
};

/** Sport colour, matching the one `app-sport-icon` paints the icon with. */
export function sportColor(sport: string | null | undefined): string {
  return SPORT_COLORS[sport ?? ''] ?? 'var(--text-muted)';
}

/** Local YYYY-MM-DD key, the format of race goal dates. */
export function localDayKey(d: Date | string): string {
  const date = new Date(d);
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${day}`;
}

/**
 * What a session still asks of the athlete: classify a race-day session (it falls on a race
 * goal date and has no race role yet), else confirm a suggested planned workout.
 */
export function pendingActionFor(
  session: SavedSession,
  raceDates: ReadonlySet<string>,
): SessionActionKind | null {
  if (!session.raceRole && raceDates.has(localDayKey(session.date))) return 'race';
  if (!session.scheduledWorkoutId && !session.unplanned && !!session.suggestedScheduledWorkoutId) {
    return 'link';
  }
  return null;
}

/** groupId updates for a link dialog result: members join the group, removed ones leave it. */
export function linkPatches(
  anchorId: string,
  change: LinkChange,
): { id: string; groupId: string | null }[] {
  const removed = change.removedIds.map((id) => ({ id, groupId: null }));
  if (change.memberIds.length === 0) return [{ id: anchorId, groupId: null }, ...removed];
  return [...change.memberIds.map((id) => ({ id, groupId: change.groupId })), ...removed];
}
