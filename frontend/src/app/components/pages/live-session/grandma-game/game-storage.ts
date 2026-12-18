/**
 * The game's corner of localStorage, one copy per Koval account: on a computer shared by
 * two riders each keeps their own career, records, ghost and settings. Framework-free, and
 * every failure (private mode, storage full) is swallowed: then nothing is remembered.
 */

const TOKEN_KEY = 'token';

/** The account the stored session token belongs to ('' when it cannot be told). */
export function storageOwner(token: string | null = stored(TOKEN_KEY)): string {
  try {
    const payload = token?.split('.')[1];
    if (!payload) return '';
    const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    const subject: unknown = claims?.sub;
    return typeof subject === 'string' || typeof subject === 'number' ? String(subject) : '';
  } catch {
    return '';
  }
}

export function readGameItem(key: string): string | null {
  const owner = storageOwner();
  if (!owner) return stored(key);
  const own = stored(`${key}:${owner}`);
  if (own !== null) return own;
  // Saved before each account had its own copy: it goes to the first rider who comes back.
  const shared = stored(key);
  if (shared === null) return null;
  writeGameItem(key, shared);
  try {
    // Only once the copy is safely there: a full storage must not cost the rider a career.
    if (stored(`${key}:${owner}`) === shared) localStorage.removeItem(key);
  } catch {
    // It stays where it was.
  }
  return shared;
}

export function writeGameItem(key: string, value: string): void {
  try {
    const owner = storageOwner();
    localStorage.setItem(owner ? `${key}:${owner}` : key, value);
  } catch {
    // Private mode or storage full.
  }
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
