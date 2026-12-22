import { beforeEach, describe, expect, it } from 'vitest';
import { ChatRoomDetail } from '../models/chat.models';
import { ChatRoomCacheService } from './chat-room-cache.service';

describe('ChatRoomCacheService', () => {
  const key = ChatRoomCacheService.keyFor('CLUB', 'c1');
  const room = () => ({ id: 'r1', currentUserMuted: false }) as ChatRoomDetail;
  let cache: ChatRoomCacheService;

  beforeEach(() => {
    localStorage.clear();
    cache = new ChatRoomCacheService();
  });

  it('changes the room that is on screen, not a copy of it', () => {
    const shown = room();
    cache.set(key, { detail: shown, messages: [] });
    cache.patchRoom('r1', { currentUserMuted: true });
    expect(shown.currentUserMuted).toBe(true);
  });

  it('forgets a room that was left, also for the next visit', () => {
    cache.set(key, { detail: room(), messages: [] });
    cache.forgetRoom('other');
    expect(cache.getPersistedRoomId(key)).toBe('r1');
    cache.forgetRoom('r1');
    expect(cache.get(key)).toBeUndefined();
    expect(cache.getPersistedRoomId(key)).toBeNull();
  });
});
