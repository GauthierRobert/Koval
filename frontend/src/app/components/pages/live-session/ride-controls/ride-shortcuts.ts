export type RideShortcut =
  | { action: 'intensity'; delta: number }
  | { action: 'grade'; delta: number }
  | { action: 'extend'; delta: 0 }
  | { action: 'previous'; delta: 0 };

/** Elements where the keys belong to the user's typing, not to the ride. */
const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Live-ride keyboard shortcuts:
 * - ↑ / ↓: intensity ±1 %, with Shift ±5 %;
 * - Page Up / Page Down: slope ±0.5 % (SIM mode);
 * - E: extend the current block by one minute;
 * - B: back to the previous block.
 */
export function rideShortcutFor(event: KeyboardEvent): RideShortcut | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  // Holding E or B must not add minutes or rewind block after block.
  if (event.repeat && isLetter(event.key)) return null;
  const target = event.target as HTMLElement | null;
  if (target && (TYPING_TAGS.has(target.tagName) || target.isContentEditable)) return null;
  switch (event.key) {
    case 'ArrowUp':
      return { action: 'intensity', delta: event.shiftKey ? 5 : 1 };
    case 'ArrowDown':
      return { action: 'intensity', delta: event.shiftKey ? -5 : -1 };
    case 'PageUp':
      return { action: 'grade', delta: 1 };
    case 'PageDown':
      return { action: 'grade', delta: -1 };
    case 'e':
    case 'E':
      return { action: 'extend', delta: 0 };
    case 'b':
    case 'B':
      return { action: 'previous', delta: 0 };
    default:
      return null;
  }
}

function isLetter(key: string): boolean {
  return key.length === 1;
}
