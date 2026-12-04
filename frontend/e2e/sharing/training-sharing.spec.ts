import { test, expect, type Page } from '@playwright/test';
import { injectAuth, type TestUser } from '../fixtures/auth.fixture';
import { SharingApi, devLoginUser, isoDate, uniqueTag } from '../fixtures/sharing.fixture';

/**
 * Training sharing, end to end against the real backend (`npm run e2e`):
 *
 *  - coach → athlete (direct assignment through a coach group, roster removal),
 *  - club → members (club assignment, session-linked workouts at club and club-group level,
 *    cancelled sessions, leaving the club),
 *  - personal workouts stay private.
 *
 * UI tests check what the recipient actually sees in the workout library (`/trainings`):
 * the source pill named after the origin, the workout card, and the detail view. API tests pin
 * the access matrix behind it. Each test creates its own users/club, so order does not matter.
 */

type World = {
  tag: string;
  coach: TestUser;
  otherCoach: TestUser;
  athlete: TestUser;
  athlete2: TestUser;
  outsider: TestUser;
  api: SharingApi;
};

let world: World;

test.beforeEach(async ({ playwright }) => {
  const ctx = await playwright.request.newContext();
  const tag = uniqueTag();
  const login = (suffix: string, name: string, role: 'COACH' | 'ATHLETE') =>
    devLoginUser(ctx, `share-${suffix}-${tag}`, `${name} ${tag}`, role);
  world = {
    tag,
    coach: await login('coach', 'Coach', 'COACH'),
    otherCoach: await login('other-coach', 'Other Coach', 'COACH'),
    athlete: await login('athlete', 'Athlete', 'ATHLETE'),
    athlete2: await login('athlete2', 'Athlete Two', 'ATHLETE'),
    outsider: await login('outsider', 'Outsider', 'ATHLETE'),
    api: new SharingApi(ctx),
  };
});

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------

async function openLibrary(page: Page, user: TestUser): Promise<void> {
  await injectAuth(page, user);
  await page.goto('/trainings');
  await expect(page.getByRole('button', { name: 'My trainings' })).toBeVisible();
}

function sourcePill(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

function workoutCard(page: Page, title: string) {
  return page.locator('.history-item', { hasText: title });
}

async function expectDetailVisible(page: Page, title: string) {
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

async function expectDetailHidden(page: Page, title: string) {
  // Unreadable workouts fall back to the library's empty state.
  await expect(page.locator('.empty-state-centered')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: title })).toHaveCount(0);
}

// ---------------------------------------------------------------------------
// Coach → athlete
// ---------------------------------------------------------------------------

test.describe('Sharing — coach to athlete', () => {
  test('athlete finds the assigned workout in the library under the coach group', async ({
    page,
  }) => {
    const { api, coach, otherCoach, athlete, tag } = world;
    const groupName = `Elite ${tag}`;
    const groupId = await api.addToRoster(coach, athlete, groupName);
    const title = `Threshold ${tag}`;
    const trainingId = await api.createTraining(coach, title);
    const unrelated = `Unrelated ${tag}`;
    await api.createTraining(otherCoach, unrelated);

    const res = await api.assign(coach, trainingId, [athlete.id], isoDate(1), { groupId });
    expect(res.status()).toBe(200);

    await openLibrary(page, athlete);
    // Group names are stored lowercased; the received origin is named after the group.
    await sourcePill(page, groupName.toLowerCase()).click();
    const card = workoutCard(page, title);
    await expect(card).toBeVisible();
    await expect(card).toContainText(coach.displayName);
    await expect(workoutCard(page, unrelated)).toHaveCount(0);

    await card.click();
    await expect(page).toHaveURL(new RegExp(`/trainings/${trainingId}$`));
    await expectDetailVisible(page, title);
  });

  test('a workout assigned to one athlete stays hidden from another', async ({ page }) => {
    const { api, coach, athlete, athlete2, tag } = world;
    const groupId = await api.addToRoster(coach, athlete, `Solo ${tag}`);
    const title = `Private plan ${tag}`;
    const trainingId = await api.createTraining(coach, title);
    expect((await api.assign(coach, trainingId, [athlete.id], isoDate(2), { groupId })).ok()).toBe(
      true,
    );

    await openLibrary(page, athlete2);
    await expect(sourcePill(page, `solo ${tag}`)).toHaveCount(0);
    await page.goto(`/trainings/${trainingId}`);
    await expectDetailHidden(page, title);
  });

  test('received workouts are read-only for the athlete', async () => {
    const { api, coach, athlete, tag } = world;
    const groupId = await api.addToRoster(coach, athlete, `RO ${tag}`);
    const trainingId = await api.createTraining(coach, `Read only ${tag}`);
    await api.assign(coach, trainingId, [athlete.id], isoDate(1), { groupId });

    expect((await api.getTraining(athlete, trainingId)).status()).toBe(200);
    expect((await api.updateTraining(athlete, trainingId, { title: 'Hijack' })).status()).toBe(403);
    expect((await api.deleteTraining(athlete, trainingId)).status()).toBe(403);
    const original = await (await api.getTraining(coach, trainingId)).json();
    expect(original.title).toBe(`Read only ${tag}`);
  });

  test('assignment is refused for athletes outside the roster and for a foreign workout', async () => {
    const { api, coach, otherCoach, athlete, outsider, tag } = world;
    await api.addToRoster(coach, athlete, `Roster ${tag}`);
    const own = await api.createTraining(coach, `Own ${tag}`);
    const foreign = await api.createTraining(otherCoach, `Foreign ${tag}`);

    expect((await api.assign(coach, own, [outsider.id], isoDate(1))).status()).toBe(400);
    expect((await api.assign(coach, foreign, [athlete.id], isoDate(1))).status()).toBe(403);
    expect((await api.assign(athlete, own, [outsider.id], isoDate(1))).status()).toBe(403);

    expect(await api.received(outsider)).toHaveLength(0);
    expect(await api.received(athlete)).toHaveLength(0);
    expect((await api.getTraining(athlete, foreign)).status()).toBe(403);
  });

  test('roster removal revokes the coach access but keeps what the athlete received', async () => {
    const { api, coach, athlete, tag } = world;
    const groupId = await api.addToRoster(coach, athlete, `Leaving ${tag}`);
    const received = await api.createTraining(coach, `Kept ${tag}`);
    await api.assign(coach, received, [athlete.id], isoDate(1), { groupId });
    const athleteOwn = await api.createTraining(athlete, `Athlete own ${tag}`);
    expect((await api.getTraining(coach, athleteOwn)).status()).toBe(200);

    expect((await api.removeFromRoster(coach, athlete.id)).status()).toBe(204);

    expect((await api.getTraining(coach, athleteOwn)).status()).toBe(403);
    expect((await api.getTraining(athlete, received)).status()).toBe(200);
    const later = await api.createTraining(coach, `Later ${tag}`);
    expect((await api.assign(coach, later, [athlete.id], isoDate(2), { groupId })).status()).toBe(
      400,
    );
  });
});

// ---------------------------------------------------------------------------
// Club → members
// ---------------------------------------------------------------------------

test.describe('Sharing — club to members', () => {
  test('club assignment appears under the club source for the targeted member only', async ({
    page,
  }) => {
    const { api, coach, athlete, athlete2, tag } = world;
    const clubName = `Velo ${tag}`;
    const clubId = await api.createClub(coach, clubName);
    await api.joinClub(athlete, clubId);
    await api.joinClub(athlete2, clubId);
    const title = `Club intervals ${tag}`;
    const trainingId = await api.createTraining(coach, title);

    expect((await api.assign(coach, trainingId, [athlete.id], isoDate(1), { clubId })).ok()).toBe(
      true,
    );

    const received = await api.received(athlete);
    expect(received).toEqual([
      expect.objectContaining({ trainingId, origin: 'CLUB', originName: clubName }),
    ]);
    expect(await api.received(athlete2)).toHaveLength(0);

    await openLibrary(page, athlete);
    await sourcePill(page, clubName).click();
    await expect(workoutCard(page, title)).toBeVisible();
  });

  test('session participants receive the workout of their own club group', async ({
    page,
    browser,
  }) => {
    const { api, coach, athlete, athlete2, tag } = world;
    const clubName = `Groups ${tag}`;
    const clubId = await api.createClub(coach, clubName);
    await api.joinClub(athlete, clubId);
    await api.joinClub(athlete2, clubId);
    const fast = await api.createClubGroup(coach, clubId, `Fast ${tag}`);
    const slow = await api.createClubGroup(coach, clubId, `Slow ${tag}`);
    await api.addToClubGroup(coach, clubId, fast, athlete.id);
    await api.addToClubGroup(coach, clubId, slow, athlete2.id);

    const fastTitle = `Fast workout ${tag}`;
    const slowTitle = `Slow workout ${tag}`;
    const fastId = await api.createTraining(coach, fastTitle);
    const slowId = await api.createTraining(coach, slowTitle);
    const session = await (await api.createSession(coach, clubId, `Saturday ${tag}`)).json();
    expect((await api.linkTraining(coach, clubId, session.id, fastId, fast)).ok()).toBe(true);
    expect((await api.linkTraining(coach, clubId, session.id, slowId, slow)).ok()).toBe(true);
    expect((await api.joinSession(athlete, clubId, session.id)).ok()).toBe(true);
    expect((await api.joinSession(athlete2, clubId, session.id)).ok()).toBe(true);

    expect(await api.received(athlete)).toEqual([
      expect.objectContaining({ trainingId: fastId, origin: 'CLUB_SESSION', originName: clubName }),
    ]);
    expect(await api.received(athlete2)).toEqual([
      expect.objectContaining({ trainingId: slowId, origin: 'CLUB_SESSION' }),
    ]);

    await openLibrary(page, athlete);
    await sourcePill(page, clubName).click();
    await expect(workoutCard(page, fastTitle)).toBeVisible();
    await expect(workoutCard(page, slowTitle)).toHaveCount(0);

    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    await openLibrary(page2, athlete2);
    await sourcePill(page2, clubName).click();
    await expect(workoutCard(page2, slowTitle)).toBeVisible();
    await expect(workoutCard(page2, fastTitle)).toHaveCount(0);
    await ctx2.close();
  });

  test('a member can open the workout of a session before joining it', async ({ page }) => {
    const { api, coach, athlete, outsider, tag } = world;
    const clubId = await api.createClub(coach, `Inline ${tag}`);
    await api.joinClub(athlete, clubId);
    const title = `Inline workout ${tag}`;
    const trainingId = await api.createTraining(coach, title);

    const res = await api.createSession(coach, clubId, `Tuesday ${tag}`, {
      linkedTrainingId: trainingId,
    });
    expect(res.ok()).toBe(true);

    await injectAuth(page, athlete);
    await page.goto(`/trainings/${trainingId}`);
    await expectDetailVisible(page, title);

    expect((await api.getTraining(outsider, trainingId)).status()).toBe(403);
  });

  test('leaving the club removes its workouts from the library', async ({ page }) => {
    const { api, coach, athlete, tag } = world;
    const clubName = `Exit ${tag}`;
    const clubId = await api.createClub(coach, clubName);
    await api.joinClub(athlete, clubId);
    const title = `Exit workout ${tag}`;
    const trainingId = await api.createTraining(coach, title);
    const session = await (await api.createSession(coach, clubId, `Exit ride ${tag}`)).json();
    await api.linkTraining(coach, clubId, session.id, trainingId);
    await api.joinSession(athlete, clubId, session.id);

    await openLibrary(page, athlete);
    await expect(sourcePill(page, clubName)).toBeVisible();

    expect((await api.leaveClub(athlete, clubId)).status()).toBe(204);

    await page.reload();
    await expect(page.getByRole('button', { name: 'My trainings' })).toBeVisible();
    await expect(sourcePill(page, clubName)).toHaveCount(0);
    await page.goto(`/trainings/${trainingId}`);
    await expectDetailHidden(page, title);
  });

  test('cancelling the session withdraws its workout from participants', async () => {
    const { api, coach, athlete, tag } = world;
    const clubId = await api.createClub(coach, `Rain ${tag}`);
    await api.joinClub(athlete, clubId);
    const trainingId = await api.createTraining(coach, `Rainy ${tag}`);
    const session = await (await api.createSession(coach, clubId, `Rainy ride ${tag}`)).json();
    await api.linkTraining(coach, clubId, session.id, trainingId);
    await api.joinSession(athlete, clubId, session.id);
    expect(await api.received(athlete)).toHaveLength(1);

    expect((await api.cancelSession(coach, clubId, session.id)).ok()).toBe(true);

    expect(await api.received(athlete)).toHaveLength(0);
  });

  test('a club coach cannot republish a workout they were only assigned', async () => {
    const { api, coach, otherCoach, athlete, tag } = world;
    // otherCoach runs a club and is coached by `coach`, who assigns them a personal workout.
    const clubId = await api.createClub(otherCoach, `Relay ${tag}`);
    await api.joinClub(athlete, clubId);
    const groupId = await api.addToRoster(coach, otherCoach, `Coaches ${tag}`);
    const prescription = await api.createTraining(coach, `Prescription ${tag}`);
    await api.assign(coach, prescription, [otherCoach.id], isoDate(1), { groupId });

    const viaCreate = await api.createSession(otherCoach, clubId, `Relay ride ${tag}`, {
      linkedTrainingId: prescription,
    });
    expect(viaCreate.status()).toBe(403);

    const session = await (await api.createSession(otherCoach, clubId, `Relay 2 ${tag}`)).json();
    expect((await api.linkTraining(otherCoach, clubId, session.id, prescription)).status()).toBe(
      403,
    );
    expect((await api.getTraining(athlete, prescription)).status()).toBe(403);
  });

  test('club members cannot modify a workout shared with the club', async () => {
    const { api, coach, athlete, tag } = world;
    const clubId = await api.createClub(coach, `Shared ${tag}`);
    await api.joinClub(athlete, clubId);
    const trainingId = await api.createTraining(coach, `Shared ${tag}`, [clubId]);

    expect((await api.clubTrainings(athlete)).map((t) => t.id)).toContain(trainingId);
    expect((await api.updateTraining(athlete, trainingId, { title: 'x' })).status()).toBe(403);
    expect((await api.deleteTraining(athlete, trainingId)).status()).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// Personal workouts
// ---------------------------------------------------------------------------

test.describe('Sharing — personal workouts', () => {
  test('a personal workout is invisible to other users, even club mates', async ({ page }) => {
    const { api, coach, athlete, athlete2, tag } = world;
    const clubId = await api.createClub(coach, `Mates ${tag}`);
    await api.joinClub(athlete, clubId);
    await api.joinClub(athlete2, clubId);
    const title = `Secret sauce ${tag}`;
    const trainingId = await api.createTraining(athlete, title);

    await openLibrary(page, athlete2);
    await expect(workoutCard(page, title)).toHaveCount(0);
    await page.goto(`/trainings/${trainingId}`);
    await expectDetailHidden(page, title);

    expect((await api.getTraining(athlete2, trainingId)).status()).toBe(403);
    expect(await api.clubTrainings(athlete2)).not.toContainEqual(
      expect.objectContaining({ id: trainingId }),
    );
  });

  test('the owner sees their own workout in "My trainings"', async ({ page }) => {
    const { api, athlete, tag } = world;
    const title = `Mine ${tag}`;
    const trainingId = await api.createTraining(athlete, title);

    await openLibrary(page, athlete);
    await expect(workoutCard(page, title)).toBeVisible();
    await workoutCard(page, title).click();
    await expect(page).toHaveURL(new RegExp(`/trainings/${trainingId}$`));
    await expectDetailVisible(page, title);
  });
});
