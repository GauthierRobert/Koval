import { describe, expect, it } from 'vitest';
import { inviteCodeFrom } from './invite-code.util';

describe('inviteCodeFrom', () => {
  it('keeps a typed code', () => {
    expect(inviteCodeFrom('  TRISQUAD ')).toBe('TRISQUAD');
    expect(inviteCodeFrom('')).toBe('');
  });

  it('takes the code out of a pasted link', () => {
    expect(inviteCodeFrom('https://koval.app/join/TRISQUAD?utm=mail')).toBe('TRISQUAD');
    expect(inviteCodeFrom('koval.app/join/A%20B')).toBe('A B');
    expect(inviteCodeFrom('koval.app/join/100%')).toBe('100%');
  });
});
