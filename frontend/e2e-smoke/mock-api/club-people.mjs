/**
 * Who is in what: opening a club, joining and leaving clubs, groups, sessions (with their waiting
 * list) and chat rooms. Follows the backend's rules: a visitor of a public club reads its sessions
 * and nothing else, a private club answers a request with PENDING, a full session with a place on
 * the waiting list, and whoever leaves a full session gives the place to the first in line.
 */
let lastId = 0;
const newId = (prefix) => `${prefix}-new-${++lastId}`;
const pad = (n) => String(n).padStart(2, '0');
const now = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

/** Not in the public list: only its link opens it. */
const PRIVATE_CLUB = {
  id: 'c-7',
  name: 'Ardennes Climbing Club',
  description: 'Hilly rides around La Roche, by invitation.',
  visibility: 'PRIVATE',
  memberCount: 17,
};

const OTHER_MEMBERS = [
  { membershipId: 'mo-1', userId: 'u-4', displayName: 'QuietLynx-3', role: 'OWNER' },
  { membershipId: 'mo-2', userId: 'u-6', displayName: 'SteadyMoose-11', role: 'MEMBER' },
];

/** The agenda of a club of the public list; a club created here starts without sessions. */
export const visitedClubSessions = (clubId, dayOffset) =>
  clubId.startsWith('c-new')
    ? []
    : [
        {
          id: `cs-${clubId}-1`,
          clubId,
          createdBy: 'u-4',
          title: 'Open evening',
          sport: 'RUNNING',
          scheduledAt: dayOffset(1, 18),
          durationMinutes: 60,
          location: 'Town hall',
          participantIds: ['u-4', 'u-6'],
          createdAt: dayOffset(-10),
        },
      ];

export const isActiveMember = (state, clubId) =>
  state.clubs.some((c) => c.id === clubId && c.currentMembershipStatus !== 'PENDING');

const MEMBERS_ONLY =
  /^\/api\/clubs\/([^/]+)\/(members|groups|recurring-sessions|race-goals|tests|stats|invite-codes)(\/|$)/;

/** What a visitor asks of a club that only its members may read (a new account has no fixture club). */
export function isMembersOnly(state, pathname) {
  const clubId = pathname.match(MEMBERS_ONLY)?.[1];
  return !!clubId && state.clubs.length > 0 && !isActiveMember(state, clubId);
}

/** Registered before the read-only club routes: the first match answers. */
export function registerClubPeople({ route, getState, clubSessionsFor, changeSession, refuse }) {
  const mine = (id) => getState().clubs.find((c) => c.id === id);
  const requireMember = (clubId) => {
    if (!isActiveMember(getState(), clubId)) {
      refuse(403, 'You must be an active member of this club', 'CLUB_NOT_A_MEMBER');
    }
  };

  route('GET', '/api/clubs/:id', ({ params }) => {
    const state = getState();
    if (params.id === 'mine') return state.clubs;
    if (params.id === 'public') return state.publicClubs;
    const known = [...state.clubs, ...state.publicClubs, PRIVATE_CLUB];
    return known.find((c) => c.id === params.id) ?? refuse(404, 'Club not found');
  });

  route('POST', '/api/clubs/:id/join', ({ params }) => {
    const state = getState();
    if (mine(params.id)) return refuse(400, 'Already a member or pending');
    const club = [...state.publicClubs, PRIVATE_CLUB].find((c) => c.id === params.id);
    if (!club) return refuse(404, 'Club not found');
    const active = club.visibility === 'PUBLIC';
    state.clubs = [
      ...state.clubs,
      {
        ...club,
        memberCount: club.memberCount + (active ? 1 : 0),
        currentMemberRole: 'MEMBER',
        currentMembershipStatus: active ? 'ACTIVE' : 'PENDING',
        membershipStatus: active ? 'ACTIVE_MEMBER' : 'PENDING_MEMBER',
      },
    ];
    return null;
  });
  route('DELETE', '/api/clubs/:id/leave', ({ params }) => {
    const state = getState();
    const club = mine(params.id);
    if (!club) return refuse(404, 'Not a member');
    if (club.currentMemberRole === 'OWNER') return refuse(403, 'Owner cannot leave the club');
    state.clubs = state.clubs.filter((c) => c !== club);
    if (club.visibility === 'PUBLIC' && !state.publicClubs.some((c) => c.id === club.id)) {
      const {
        currentMemberRole: _r,
        currentMembershipStatus: _s,
        membershipStatus: _m,
        ...rest
      } = club;
      state.publicClubs = [...state.publicClubs, { ...rest, memberCount: club.memberCount - 1 }];
    }
    return null;
  });

  // ---- Members ----
  const membersOf = (club) => {
    const state = getState();
    if (club.id === 'c-1') return state.clubMembers ?? [];
    const { id: userId, displayName } = state.user;
    const me = { membershipId: 'mo-me', userId, displayName, role: club.currentMemberRole };
    return club.currentMemberRole === 'OWNER' ? [me] : [me, ...OTHER_MEMBERS];
  };
  // Paged like the backend: a page shorter than `size` is the last one. Tags are the groups.
  route('GET', '/api/clubs/:id/members', ({ params, query }) => {
    if (!mine(params.id)) return [];
    const page = Math.max(Number(query.get('page') ?? 0), 0);
    const size = Math.min(Math.max(Number(query.get('size') ?? 100), 1), 200);
    const groups = groupsOf(params.id);
    return membersOf(mine(params.id))
      .slice(page * size, (page + 1) * size)
      .map((m) => ({
        ...m,
        tags: groups.filter((g) => g.memberIds.includes(m.userId)).map((g) => g.name),
      }));
  });

  // ---- Groups ----
  const groupsOf = (clubId) => (getState().clubGroups ?? []).filter((g) => g.clubId === clubId);
  const groupOf = (params) =>
    groupsOf(params.id).find((g) => g.id === params.groupId) ?? refuse(404, 'Group not found');
  const setMember = (params, userId, member) => {
    const group = groupOf(params);
    const others = group.memberIds.filter((id) => id !== userId);
    group.memberIds = member ? [...others, userId] : others;
    return group;
  };

  route('GET', '/api/clubs/:id/groups', ({ params }) => groupsOf(params.id));
  route('POST', '/api/clubs/:id/groups', ({ params, body }) => {
    if (groupsOf(params.id).some((g) => g.name === body.name)) {
      return refuse(400, 'Group with this name already exists in the club');
    }
    const state = getState();
    const group = { id: newId('cg'), clubId: params.id, name: body.name, memberIds: [] };
    state.clubGroups = [...(state.clubGroups ?? []), group];
    return group;
  });
  route('DELETE', '/api/clubs/:id/groups/:groupId', ({ params }) => {
    const group = groupOf(params);
    getState().clubGroups = getState().clubGroups.filter((g) => g !== group);
    return null;
  });
  route('POST', '/api/clubs/:id/groups/:groupId/join', ({ params }) =>
    setMember(params, getState().user.id, true),
  );
  route('DELETE', '/api/clubs/:id/groups/:groupId/leave', ({ params }) =>
    setMember(params, getState().user.id, false),
  );
  route('POST', '/api/clubs/:id/groups/:groupId/members/:userId', ({ params }) =>
    setMember(params, params.userId, true),
  );
  route('DELETE', '/api/clubs/:id/groups/:groupId/members/:userId', ({ params }) =>
    setMember(params, params.userId, false),
  );

  // ---- Sessions ----
  const sessionOf = (params) =>
    clubSessionsFor(params.id).find((s) => s.id === params.sessionId) ??
    refuse(404, 'Session not found');
  const save = (session, participantIds, waitingList) => {
    changeSession(session.id, { participantIds, waitingList });
    return { ...session, participantIds, waitingList };
  };
  route('POST', '/api/clubs/:id/sessions/:sessionId/join', ({ params }) => {
    requireMember(params.id);
    const me = getState().user.id;
    const session = sessionOf(params);
    const { participantIds = [], waitingList = [], maxParticipants } = session;
    if (session.cancelled) return refuse(409, 'Cannot join a cancelled session');
    if (participantIds.includes(me) || waitingList.some((w) => w.userId === me)) return session;
    return maxParticipants != null && participantIds.length >= maxParticipants
      ? save(session, participantIds, [...waitingList, { userId: me, joinedAt: now() }])
      : save(session, [...participantIds, me], waitingList);
  });
  route('DELETE', '/api/clubs/:id/sessions/:sessionId/join', ({ params }) => {
    const me = getState().user.id;
    const session = sessionOf(params);
    const { participantIds = [], waitingList = [], maxParticipants } = session;
    if (!participantIds.includes(me)) {
      return save(
        session,
        participantIds,
        waitingList.filter((w) => w.userId !== me),
      );
    }
    const left = participantIds.filter((id) => id !== me);
    const promoted = maxParticipants != null && left.length < maxParticipants && waitingList[0];
    return promoted
      ? save(session, [...left, promoted.userId], waitingList.slice(1))
      : save(session, left, waitingList);
  });

  registerChat({ route, getState, mine, groupsOf, refuse });
}

/** One room per club, club group, club goal and pair of people; each keeps its messages. */
function registerChat({ route, getState, mine, groupsOf, refuse }) {
  const at = (days, hour) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:00:00`;
  };
  const message = (id, roomId, [senderId, senderDisplayName], content, createdAt) => ({
    id,
    roomId,
    senderId,
    senderDisplayName,
    senderProfilePicture: null,
    content,
    createdAt,
    editedAt: null,
    deleted: false,
    type: 'TEXT',
  });
  const firstMessages = (roomId) =>
    roomId !== 'room-1'
      ? []
      : [
          ['u-2', 'BraveFalcon-7', 'Who is in for Saturday? Forecast says dry.', at(-1, 18)],
          ['u-3', 'CalmHeron-19', 'Count me in. Meeting at the usual café at 7:00.', at(-1, 19)],
          ['u-me', 'Alex Rider', 'Same here, bringing spare tubes.', at(0, 9)],
        ].map(([id, name, text, when], i) =>
          message(`cm-${i + 1}`, roomId, [id, name], text, when),
        );
  const chat = () => (getState().chat ??= { rooms: {}, messages: {} });
  const messagesOf = (roomId) => (chat().messages[roomId] ??= firstMessages(roomId));
  const everyMessage = () => Object.values(chat().messages).flat();
  const roomOf = (id, values) => {
    const { rooms } = chat();
    return (rooms[id] ??= {
      id,
      scopeRefId: null,
      clubId: null,
      joinable: false,
      archived: false,
      createdAt: at(-30, 9),
      createdBy: getState().user.id,
      lastMessageAt: at(0, 9),
      currentUserIsMember: true,
      currentUserMuted: false,
      currentUserLastReadAt: at(0, 9),
      otherUserId: null,
      ...values,
    });
  };
  const clubRoom = (clubId) =>
    roomOf(clubId === 'c-1' ? 'room-1' : `room-${clubId}`, {
      scope: 'CLUB',
      clubId,
      title: mine(clubId)?.name ?? 'Club',
    });
  const known = (id) => {
    if (id === 'room-1') clubRoom('c-1');
    return chat().rooms[id] ?? refuse(404, 'Chat room not found');
  };

  route('GET', '/api/chat/rooms', () => {
    if (mine('c-1')) clubRoom('c-1');
    return Object.values(chat().rooms)
      .filter((r) => r.currentUserIsMember)
      .map((r) => {
        const last = messagesOf(r.id).at(-1);
        return {
          ...r,
          muted: r.currentUserMuted,
          lastMessagePreview: last?.content ?? null,
          lastMessageSenderId: last?.senderId ?? null,
          unreadCount: 0,
        };
      });
  });
  route('GET', '/api/chat/rooms/by-parent', ({ query }) => {
    const [scope, clubId, refId] = ['scope', 'clubId', 'refId'].map((key) => query.get(key));
    // Opening a room from its club gives the caller their place back, like the backend.
    const enter = (room) => Object.assign(room, { currentUserIsMember: true });
    if (scope === 'CLUB' || !scope) return enter(clubRoom(clubId));
    const group = groupsOf(clubId).find((g) => g.id === refId);
    const title = group?.name ?? query.get('title') ?? 'Goal';
    const joinable = scope === 'OBJECTIVE';
    return enter(roomOf(`room-${refId}`, { scope, clubId, scopeRefId: refId, title, joinable }));
  });
  route('POST', '/api/chat/rooms/direct', ({ body }) => {
    const pair = [getState().user.id, body.otherUserId].sort().join('_');
    return roomOf(`room-${pair}`, {
      scope: 'DIRECT',
      scopeRefId: pair,
      title: 'Direct message',
      joinable: false,
      otherUserId: body.otherUserId,
    });
  });
  route('GET', '/api/chat/rooms/:roomId', ({ params }) => known(params.roomId));
  const requireRoom = (id) =>
    known(id).currentUserIsMember ? id : refuse(403, 'Not an active member of this chat room');
  route('GET', '/api/chat/rooms/:roomId/messages', ({ params, query }) =>
    query.get('before') ? [] : messagesOf(requireRoom(params.roomId)),
  );
  route('POST', '/api/chat/rooms/:roomId/messages', ({ params, body }) => {
    const { user } = getState();
    const sent = message(
      newId('cm'),
      requireRoom(params.roomId),
      [user.id, user.displayName],
      body.content,
      now(),
    );
    messagesOf(params.roomId).push(sent);
    return sent;
  });
  for (const [action, change] of [
    ['join', () => ({ currentUserIsMember: true })],
    ['leave', () => ({ currentUserIsMember: false })],
    ['mute', (body) => ({ currentUserMuted: !!body?.muted })],
    ['read', () => ({ currentUserLastReadAt: now() })],
  ]) {
    route('POST', `/api/chat/rooms/:roomId/${action}`, ({ params, body }) => {
      Object.assign(known(params.roomId), change(body));
      return null;
    });
  }
  const messageOf = (id) =>
    everyMessage().find((m) => m.id === id) ?? refuse(404, 'Message not found');
  route('PATCH', '/api/chat/messages/:id', ({ params, body }) =>
    Object.assign(messageOf(params.id), { content: body.content, editedAt: now() }),
  );
  route('DELETE', '/api/chat/messages/:id', ({ params }) => {
    Object.assign(messageOf(params.id), { deleted: true, content: '' });
    return null;
  });
}
