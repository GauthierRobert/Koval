import { beforeEach, describe, expect, it } from 'vitest';
import { hasLeftRoom, rememberLeftRoom } from './left-rooms';

describe('left chat rooms', () => {
  beforeEach(() => localStorage.clear());

  it('remembers a room per account until it is opened again', () => {
    rememberLeftRoom('u1', 'CLUB:c1', true);
    rememberLeftRoom('u1', 'CLUB:c1', true);
    expect(hasLeftRoom('u1', 'CLUB:c1')).toBe(true);
    expect(hasLeftRoom('u2', 'CLUB:c1')).toBe(false);
    expect(hasLeftRoom('u1', 'GROUP:g1')).toBe(false);

    rememberLeftRoom('u1', 'CLUB:c1', false);
    expect(hasLeftRoom('u1', 'CLUB:c1')).toBe(false);
  });

  it('survives a damaged value', () => {
    localStorage.setItem('koval.clubChat.left.u1', '{');
    expect(hasLeftRoom('u1', 'CLUB:c1')).toBe(false);
  });
});
