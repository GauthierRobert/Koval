import { isServerDown } from '../../../utils/failure-message.util';

/** The backend refuses a code with an English sentence: matched here to say it in the user's language. */
const REASONS: ReadonlyArray<[pattern: RegExp, key: string]> = [
  [/expired/i, 'CLUB_JOIN.ERROR_EXPIRED'],
  [/maximum/i, 'CLUB_JOIN.ERROR_FULL'],
  [/no longer (active|valid)/i, 'CLUB_JOIN.ERROR_INACTIVE'],
];

/**
 * Why an invite code was refused, as a translation key; null when the code was never judged
 * (server unreachable), so asking again with the same code makes sense.
 */
export function inviteFailureKey(error: unknown): string | null {
  if (isServerDown(error)) return null;
  const message = (error as { error?: { message?: unknown } | null } | null)?.error?.message;
  const known = REASONS.find(([pattern]) => typeof message === 'string' && pattern.test(message));
  return known?.[1] ?? 'CLUB_JOIN.ERROR_UNKNOWN_CODE';
}

/** Accepts a bare code or a full invite link (`…/clubs/join/CODE`). */
export function parseInviteCode(raw: string): string {
  const trimmed = raw.trim();
  const fromLink = trimmed.match(/\/clubs\/join\/([^/?#\s]+)/);
  return (fromLink ? fromLink[1] : trimmed).replace(/\s+/g, '');
}
