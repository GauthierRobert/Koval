import { afterEach, describe, expect, it, vi } from 'vitest';
import { readGameItem, storageOwner, writeGameItem } from './game-storage';

const tokenFor = (sub: string) => `h.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.s`;

describe('game storage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('reads the account from the session token, or nothing from one it cannot read', () => {
    expect(storageOwner(tokenFor('u1'))).toBe('u1');
    expect(storageOwner('mock-token')).toBe('');
    expect(storageOwner('a.%%%.c')).toBe('');
    expect(storageOwner(null)).toBe('');
  });

  it('keeps one copy per account', () => {
    localStorage.setItem('token', tokenFor('anna'));
    writeGameItem('k', 'hers');
    localStorage.setItem('token', tokenFor('ben'));
    expect(readGameItem('k')).toBeNull();
    writeGameItem('k', 'his');
    localStorage.setItem('token', tokenFor('anna'));
    expect(readGameItem('k')).toBe('hers');
  });

  it('hands what was saved before to the first rider who comes back, once', () => {
    localStorage.setItem('k', 'old');
    localStorage.setItem('token', tokenFor('anna'));
    expect(readGameItem('k')).toBe('old');
    expect(localStorage.getItem('k')).toBeNull();
    localStorage.setItem('token', tokenFor('ben'));
    expect(readGameItem('k')).toBeNull();
  });

  it('leaves what was saved before in place when the storage is full', () => {
    localStorage.setItem('k', 'old');
    localStorage.setItem('token', tokenFor('anna'));
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(readGameItem('k')).toBe('old');
    expect(localStorage.getItem('k')).toBe('old');
    // Room again on a later visit: the move goes through.
    full.mockRestore();
    expect(readGameItem('k')).toBe('old');
    expect(localStorage.getItem('k')).toBeNull();
    expect(readGameItem('k')).toBe('old');
  });

  it('uses the plain key when nobody is signed in', () => {
    writeGameItem('k', 'v');
    expect(localStorage.getItem('k')).toBe('v');
    expect(readGameItem('k')).toBe('v');
  });
});
