/** Role or status shown for a club, derived from `membershipStatus` (e.g. `ACTIVE_OWNER`). */
export type MembershipBadge = 'OWNER' | 'ADMIN' | 'COACH' | 'MEMBER' | 'PENDING' | null;

export function membershipBadge(status: string | undefined): MembershipBadge {
  if (!status) return null;
  if (status.startsWith('PENDING')) return 'PENDING';
  if (status.endsWith('_OWNER')) return 'OWNER';
  if (status.endsWith('_ADMIN')) return 'ADMIN';
  if (status.endsWith('_COACH')) return 'COACH';
  return 'MEMBER';
}
