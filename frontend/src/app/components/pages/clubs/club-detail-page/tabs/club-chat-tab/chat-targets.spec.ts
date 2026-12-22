import { describe, expect, it } from 'vitest';
import { ChatMessage, ChatRoomSummary } from '../../../../../../models/chat.models';
import { ClubGroup, ClubRaceGoalResponse } from '../../../../../../models/club.model';
import { chatTargets, withMessage } from './chat-targets';

const groups = [
  { id: 'g1', clubId: 'c1', name: 'Climbers', memberIds: ['me'] },
  { id: 'g2', clubId: 'c1', name: 'Sprinters', memberIds: ['other'] },
  { id: 'g3', clubId: 'c2', name: 'Elsewhere', memberIds: ['me'] },
] as unknown as ClubGroup[];
const goals = [
  { raceId: 'r1', title: 'Liège', participants: [{ userId: 'me' }] },
  { title: 'Own race', raceDate: '2027-05-01', participants: [{ userId: 'me' }] },
  { raceId: 'r3', title: 'Not mine', participants: [{ userId: 'other' }] },
] as unknown as ClubRaceGoalResponse[];
const rooms = [
  { id: 'a', clubId: 'c1', scope: 'CLUB', lastMessagePreview: 'Hello' },
  { id: 'b', clubId: 'c2', scope: 'GROUP', scopeRefId: 'g1', lastMessagePreview: 'Wrong club' },
] as unknown as ChatRoomSummary[];

describe('chatTargets', () => {
  it('lists the club, then only the groups and goals the member shares', () => {
    const keys = chatTargets('c1', 'me', groups, goals, rooms).map((t) => t.key);
    expect(keys).toEqual(['CLUB:c1', 'GROUP:g1', 'OBJECTIVE:r1', 'OBJECTIVE:Own race|2027-05-01']);
  });

  it('takes the preview from the room of this club', () => {
    const [club, group] = chatTargets('c1', 'me', groups, goals, rooms);
    expect(club.lastMessagePreview).toBe('Hello');
    expect(group.lastMessagePreview).toBeNull();
  });

  it('only has the club room until the user is known', () => {
    expect(chatTargets('c1', null, groups, goals, rooms)).toHaveLength(1);
  });
});

describe('withMessage', () => {
  it('previews the new message in its room and ignores the others', () => {
    const msg = { roomId: 'a', content: 'New', createdAt: 'now', senderId: 'x' } as ChatMessage;
    expect(withMessage(rooms, msg)?.map((r) => r.lastMessagePreview)).toEqual([
      'New',
      'Wrong club',
    ]);
    expect(withMessage(rooms, { ...msg, roomId: 'z' })).toBeNull();
  });
});
