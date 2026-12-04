import { type APIRequestContext, type APIResponse } from '@playwright/test';
import { type TestUser } from './auth.fixture';

/**
 * API helpers for the training-sharing suite. Every test builds its own little world (coach,
 * athletes, club…) with ids suffixed by a per-run token, so tests never see each other's data
 * even though the e2e backend database is shared and never wiped.
 */

const API_URL = 'http://localhost:8080';

function auth(user: TestUser) {
  return { Authorization: `Bearer ${user.token}` };
}

async function ok<T = any>(res: APIResponse, what: string): Promise<T> {
  if (!res.ok()) {
    throw new Error(`${what} failed: ${res.status()} ${await res.text()}`);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Unique, readable suffix for this test's users and objects. */
export function uniqueTag(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export async function devLoginUser(
  api: APIRequestContext,
  userId: string,
  displayName: string,
  role: 'COACH' | 'ATHLETE',
): Promise<TestUser> {
  const res = await api.post(`${API_URL}/api/auth/dev/login`, {
    data: { userId, displayName, role },
  });
  const body = await ok<any>(res, `devLogin(${userId})`);
  if (body.user?.needsCguAcceptance) {
    await api.post(`${API_URL}/api/auth/cgu/accept`, {
      headers: { Authorization: `Bearer ${body.token}` },
    });
  }
  return { id: userId, displayName, role, token: body.token };
}

export function isoDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().split('T')[0];
}

/** Thin, typed wrapper over the REST endpoints involved in sharing. */
export class SharingApi {
  constructor(private readonly api: APIRequestContext) {}

  // ---- trainings ----

  async createTraining(user: TestUser, title: string, clubIds: string[] = []): Promise<string> {
    const res = await this.api.post(`${API_URL}/api/trainings`, {
      headers: auth(user),
      data: {
        title,
        sportType: 'CYCLING',
        trainingType: 'ENDURANCE',
        clubIds,
        blocks: [
          { type: 'WARMUP', durationSeconds: 300, powerTargetPercent: 50, label: 'Warm Up' },
          { type: 'STEADY', durationSeconds: 1200, powerTargetPercent: 75, label: 'Main Set' },
          { type: 'COOLDOWN', durationSeconds: 300, powerTargetPercent: 40, label: 'Cool Down' },
        ],
      },
    });
    return (await ok<{ id: string }>(res, `createTraining(${title})`)).id;
  }

  getTraining(user: TestUser, trainingId: string): Promise<APIResponse> {
    return this.api.get(`${API_URL}/api/trainings/${trainingId}`, { headers: auth(user) });
  }

  updateTraining(user: TestUser, trainingId: string, data: object): Promise<APIResponse> {
    return this.api.put(`${API_URL}/api/trainings/${trainingId}`, { headers: auth(user), data });
  }

  deleteTraining(user: TestUser, trainingId: string): Promise<APIResponse> {
    return this.api.delete(`${API_URL}/api/trainings/${trainingId}`, { headers: auth(user) });
  }

  async received(user: TestUser): Promise<any[]> {
    const res = await this.api.get(`${API_URL}/api/trainings/received`, { headers: auth(user) });
    return ok<any[]>(res, 'received');
  }

  async clubTrainings(user: TestUser): Promise<any[]> {
    const res = await this.api.get(`${API_URL}/api/trainings/club-trainings`, {
      headers: auth(user),
    });
    return ok<any[]>(res, 'club-trainings');
  }

  // ---- coach ----

  /** Creates a personal coach group and enrols the athlete through an invite code. */
  async addToRoster(coach: TestUser, athlete: TestUser, groupName: string): Promise<string> {
    const group = await ok<{ id: string }>(
      await this.api.post(`${API_URL}/api/groups`, {
        headers: auth(coach),
        data: { name: groupName, maxAthletes: 50 },
      }),
      'createGroup',
    );
    const invite = await ok<{ code: string }>(
      await this.api.post(`${API_URL}/api/coach/invite-codes`, {
        headers: auth(coach),
        data: { groups: [group.id], maxUses: 10 },
      }),
      'createInviteCode',
    );
    await ok(
      await this.api.post(`${API_URL}/api/coach/redeem-invite`, {
        headers: auth(athlete),
        data: { code: invite.code },
      }),
      'redeemInvite',
    );
    return group.id;
  }

  assign(
    coach: TestUser,
    trainingId: string,
    athleteIds: string[],
    scheduledDate: string,
    opts: { groupId?: string; clubId?: string } = {},
  ): Promise<APIResponse> {
    return this.api.post(`${API_URL}/api/coach/assign`, {
      headers: auth(coach),
      data: { trainingId, athleteIds, scheduledDate, ...opts },
    });
  }

  removeFromRoster(coach: TestUser, athleteId: string): Promise<APIResponse> {
    return this.api.delete(`${API_URL}/api/coach/athletes/${athleteId}`, { headers: auth(coach) });
  }

  // ---- clubs ----

  async createClub(owner: TestUser, name: string, visibility: 'PUBLIC' | 'PRIVATE' = 'PUBLIC') {
    const res = await this.api.post(`${API_URL}/api/clubs`, {
      headers: auth(owner),
      data: { name, description: 'E2E sharing club', location: 'Brussels', visibility },
    });
    return (await ok<{ id: string }>(res, `createClub(${name})`)).id;
  }

  async joinClub(user: TestUser, clubId: string): Promise<{ id: string; status: string }> {
    return ok(
      await this.api.post(`${API_URL}/api/clubs/${clubId}/join`, { headers: auth(user) }),
      'joinClub',
    );
  }

  leaveClub(user: TestUser, clubId: string): Promise<APIResponse> {
    return this.api.delete(`${API_URL}/api/clubs/${clubId}/leave`, { headers: auth(user) });
  }

  async createClubGroup(admin: TestUser, clubId: string, name: string): Promise<string> {
    const res = await this.api.post(`${API_URL}/api/clubs/${clubId}/groups`, {
      headers: auth(admin),
      data: { name },
    });
    return (await ok<{ id: string }>(res, `createClubGroup(${name})`)).id;
  }

  async addToClubGroup(admin: TestUser, clubId: string, groupId: string, userId: string) {
    await ok(
      await this.api.post(`${API_URL}/api/clubs/${clubId}/groups/${groupId}/members/${userId}`, {
        headers: auth(admin),
      }),
      'addToClubGroup',
    );
  }

  createSession(
    admin: TestUser,
    clubId: string,
    title: string,
    opts: { linkedTrainingId?: string; clubGroupId?: string; daysFromToday?: number } = {},
  ): Promise<APIResponse> {
    const at = new Date();
    at.setDate(at.getDate() + (opts.daysFromToday ?? 1));
    at.setHours(18, 0, 0, 0);
    // Local wall-clock time without offset, as the backend expects a LocalDateTime.
    const pad = (n: number) => String(n).padStart(2, '0');
    const scheduledAt = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T18:00:00`;
    return this.api.post(`${API_URL}/api/clubs/${clubId}/sessions`, {
      headers: auth(admin),
      data: {
        title,
        sport: 'CYCLING',
        scheduledAt,
        maxParticipants: 20,
        linkedTrainingId: opts.linkedTrainingId,
        clubGroupId: opts.clubGroupId,
      },
    });
  }

  linkTraining(
    admin: TestUser,
    clubId: string,
    sessionId: string,
    trainingId: string,
    clubGroupId?: string,
  ): Promise<APIResponse> {
    return this.api.put(`${API_URL}/api/clubs/${clubId}/sessions/${sessionId}/link-training`, {
      headers: auth(admin),
      data: { trainingId, clubGroupId: clubGroupId ?? null },
    });
  }

  joinSession(user: TestUser, clubId: string, sessionId: string): Promise<APIResponse> {
    return this.api.post(`${API_URL}/api/clubs/${clubId}/sessions/${sessionId}/join`, {
      headers: auth(user),
    });
  }

  cancelSession(admin: TestUser, clubId: string, sessionId: string): Promise<APIResponse> {
    return this.api.put(`${API_URL}/api/clubs/${clubId}/sessions/${sessionId}/cancel`, {
      headers: auth(admin),
      data: { reason: 'E2E cancel' },
    });
  }
}
