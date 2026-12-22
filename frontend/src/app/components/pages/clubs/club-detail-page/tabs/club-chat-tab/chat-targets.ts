import { ChatMessage, ChatRoomScope, ChatRoomSummary } from '../../../../../../models/chat.models';
import { ClubGroup, ClubRaceGoalResponse } from '../../../../../../models/club.model';

/** A room the member can open from the club's chat tab. */
export interface ChatTarget {
  key: string;
  scope: ChatRoomScope;
  refId?: string;
  title: string;
  badge: 'CLUB' | 'GROUP' | 'OBJECTIVE';
  /** Preview of the latest message in the matching room, if any. */
  lastMessagePreview?: string | null;
}

export function clubRoom(clubId: string): ChatTarget {
  return { key: `CLUB:${clubId}`, scope: 'CLUB', title: 'Club', badge: 'CLUB' };
}

/** The club's room, then one per group the member is in and one per race goal they share. */
export function chatTargets(
  clubId: string,
  userId: string | null,
  groups: readonly ClubGroup[],
  raceGoals: readonly ClubRaceGoalResponse[],
  rooms: readonly ChatRoomSummary[],
): ChatTarget[] {
  const targets: ChatTarget[] = [clubRoom(clubId)];
  if (userId) {
    const mine = groups.filter((g) => g.clubId === clubId && g.memberIds.includes(userId));
    const shared = raceGoals.filter((g) => g.participants.some((p) => p.userId === userId));
    targets.push(...mine.map(groupRoom), ...shared.map(goalRoom));
  }
  return targets.map((target) => ({
    ...target,
    lastMessagePreview: previewOf(target, clubId, rooms),
  }));
}

/** The rooms with this message as the latest of its own; null when it belongs to none of them. */
export function withMessage(
  rooms: readonly ChatRoomSummary[],
  msg: ChatMessage,
): ChatRoomSummary[] | null {
  if (!rooms.some((room) => room.id === msg.roomId)) return null;
  return rooms.map((room) =>
    room.id === msg.roomId
      ? {
          ...room,
          lastMessageAt: msg.createdAt,
          lastMessagePreview: msg.content,
          lastMessageSenderId: msg.senderId,
        }
      : room,
  );
}

function groupRoom(group: ClubGroup): ChatTarget {
  return {
    key: `GROUP:${group.id}`,
    scope: 'GROUP',
    refId: group.id,
    title: group.name,
    badge: 'GROUP',
  };
}

function goalRoom(goal: ClubRaceGoalResponse): ChatTarget {
  const refId = goal.raceId ?? `${goal.title}|${goal.raceDate ?? ''}`;
  return {
    key: `OBJECTIVE:${refId}`,
    scope: 'OBJECTIVE',
    refId,
    title: goal.title,
    badge: 'OBJECTIVE',
  };
}

function previewOf(
  target: ChatTarget,
  clubId: string,
  rooms: readonly ChatRoomSummary[],
): string | null {
  const room = rooms.find(
    (r) =>
      r.scope === target.scope &&
      r.clubId === clubId &&
      (r.scopeRefId ?? null) === (target.refId ?? null),
  );
  return room?.lastMessagePreview ?? null;
}
