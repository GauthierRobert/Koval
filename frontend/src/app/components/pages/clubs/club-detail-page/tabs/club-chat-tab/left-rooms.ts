/**
 * The rooms somebody left, remembered on this device. The server puts a member back in a room as
 * soon as it is opened, so the chat page must not open one of these by itself.
 */
const keyFor = (userId: string | undefined) => `koval.clubChat.left.${userId ?? ''}`;

function read(userId: string | undefined): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(keyFor(userId)) ?? '[]');
    return Array.isArray(stored) ? stored.filter((key) => typeof key === 'string') : [];
  } catch {
    return [];
  }
}

export function hasLeftRoom(userId: string | undefined, room: string): boolean {
  return read(userId).includes(room);
}

export function rememberLeftRoom(userId: string | undefined, room: string, left: boolean): void {
  const others = read(userId).filter((key) => key !== room);
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(left ? [...others, room] : others));
  } catch {
    // No storage: the room opens again at the next visit, as it did before.
  }
}
