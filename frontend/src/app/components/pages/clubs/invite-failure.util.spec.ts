import { describe, expect, it } from 'vitest';
import { inviteFailureKey, parseInviteCode } from './invite-failure.util';

const refused = (status: number, message?: string) => ({ status, error: { message } });

describe('inviteFailureKey', () => {
  it('names the reason the backend gave', () => {
    expect(inviteFailureKey(refused(400, 'Invite code has expired'))).toBe(
      'CLUB_JOIN.ERROR_EXPIRED',
    );
    expect(inviteFailureKey(refused(400, 'Invite code has reached maximum uses'))).toBe(
      'CLUB_JOIN.ERROR_FULL',
    );
    expect(inviteFailureKey(refused(400, 'Invite code is no longer active'))).toBe(
      'CLUB_JOIN.ERROR_INACTIVE',
    );
  });

  it('says that no club uses the code when it is unknown', () => {
    expect(inviteFailureKey(refused(404, 'Invalid invite code'))).toBe(
      'CLUB_JOIN.ERROR_UNKNOWN_CODE',
    );
  });

  it('does not blame the code when the server did not answer', () => {
    expect(inviteFailureKey(refused(0))).toBeNull();
    expect(inviteFailureKey(refused(503))).toBeNull();
  });
});

describe('parseInviteCode', () => {
  it('takes the code out of a full link, and removes spaces', () => {
    expect(parseInviteCode(' https://koval.app/clubs/join/RIDE4K?x=1 ')).toBe('RIDE4K');
    expect(parseInviteCode('RIDE 4K')).toBe('RIDE4K');
  });
});
