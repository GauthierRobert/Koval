import {
  expect,
  expectRideElapsedAtLeast,
  failApi,
  failApiWith,
  resetMockApi,
  restoreApi,
  startRide,
  test,
} from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Whole journeys, start to end, with the keyboard: one describe per area. What a single screen
 * does is tested in flows.spec.ts, what it does when the server fails in states.spec.ts.
 */

const MOCK_API = process.env['MOCK_API_URL'] ?? 'http://localhost:8080';

/** Opens an entry of the account menu (inside the "More" drawer on phones). */
async function openAccountEntry(page: Page, name: string, isMobile: boolean): Promise<void> {
  if (isMobile) await page.getByRole('button', { name: 'More', exact: true }).press('Enter');
  await page.getByRole('button', { name: /^Account menu/ }).press('Enter');
  await page.getByRole('menuitem', { name }).press('Enter');
}

test.describe('shell: signing in and out', () => {
  test.use({ signedIn: false });
  test.beforeEach(() => resetMockApi());

  test('a new athlete signs in, answers the minimum and gets a dashboard', async ({
    page,
    problems,
  }) => {
    await resetMockApi({ empty: true });
    await fetch(`${MOCK_API}/api/auth/me`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        role: 'ATHLETE',
        needsOnboarding: true,
        needsCguAcceptance: true,
        ftp: null,
        functionalThresholdPace: null,
        criticalSwimSpeed: null,
      }),
    });
    await page.goto('/');
    await page.getByRole('link', { name: 'Get started' }).first().press('Enter');
    await page.getByRole('button', { name: 'Connect with Strava' }).press('Enter');

    await expect(page).toHaveURL(/\/onboarding/);
    await page.getByRole('button', { name: /Cycling/ }).press('Space');
    await page.getByRole('button', { name: 'Continue' }).press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('What is your cycling FTP?');
    await page.getByLabel('Bike FTP').fill('250');
    await page.getByLabel('Bike FTP').press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Last check');
    await page.getByRole('checkbox', { name: /I accept/ }).press('Space');

    await failApi(page, '/api/auth/onboarding');
    await page.getByRole('button', { name: 'Get started' }).press('Enter');
    await expect(page.getByText('Your answers could not be saved')).toBeVisible();
    await restoreApi(page);
    await page.getByRole('button', { name: 'Get started' }).press('Enter');
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Get started with Koval')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // First day: the guide and what to do today, no cards that can only be empty.
    await expect(page.getByRole('heading', { name: 'Readiness' })).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  for (const [what, link, landing] of [
    ['coach', '/join/COACH1', /\/join\/COACH1/],
    ['club', '/clubs/join/CLUB1', /\/clubs\/c-1/],
  ] as const) {
    test(`a ${what} invite link survives the sign-in`, async ({ page, problems }) => {
      await page.goto(link);
      await expect(page).toHaveURL(/\/login/);
      await page.getByRole('button', { name: 'Connect with Strava' }).press('Enter');
      await expect(page).toHaveURL(landing);
      await expect(page.locator('#main-content')).toBeFocused();
      expect(problems.errors).toEqual([]);
    });
  }

  test('an expired session comes back to its page, and logging out leaves nothing', async ({
    page,
    problems,
    isMobile,
  }) => {
    await page.goto('/login');
    await page.evaluate(() => localStorage.setItem('token', 'mock-token'));
    await failApiWith(page, 401, '/api/goals');
    await page.goto('/goals');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText(/You are no longer signed in/)).toHaveCount(1);
    await restoreApi(page);
    await page.getByRole('button', { name: 'Connect with Strava' }).press('Enter');
    await expect(page).toHaveURL(/\/goals/);

    await openAccountEntry(page, 'Log out', isMobile);
    await expect(page).toHaveURL(/\/login/);
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
    await page.goto('/goals');
    await expect(page).toHaveURL(/\/login/);
    expect(problems.errors).toEqual([]);
  });

  test('an assistant is connected from its own link, then revoked', async ({ page, problems }) => {
    const back = 'https://assistant.example/callback';
    await page.route(`${back}**`, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>Back in the assistant</h1>' }),
    );
    const query = new URLSearchParams({
      client_id: 'mcp_c0de',
      redirect_uri: back,
      response_type: 'code',
      code_challenge: 'x',
      code_challenge_method: 'S256',
    });
    await page.goto(`/oauth/authorize?${query.toString()}`);
    await expect(page).toHaveURL(/\/login/);
    await page.getByRole('button', { name: 'Connect with Strava' }).press('Enter');
    await expect(page.getByText('Claude Desktop wants to connect')).toBeVisible();
    await page.getByRole('button', { name: 'Connect' }).press('Enter');
    await expect(page.getByText('Back in the assistant')).toBeVisible();
    expect(page.url()).toContain('code=');

    await page.goto('/oauth-clients');
    await page.getByRole('button', { name: /Claude Desktop/ }).press('Enter');
    await page.getByTestId('confirm-dialog-confirm').press('Enter');
    await expect(page.getByRole('button', { name: /Claude Desktop/ })).toHaveCount(0);
    await expect(page.locator('body')).not.toBeFocused();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('shell: search, settings and connected apps', () => {
  test.beforeEach(() => resetMockApi());

  test('the search finds help, and a workout by its name', async ({ page, problems }) => {
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('combobox')).toBeFocused();
    await page.keyboard.type('help');
    await expect(page.getByRole('option', { name: 'Privacy policy' })).toBeVisible();
    await page.getByRole('combobox').fill('sweet spot');
    await expect(page.getByRole('option', { name: /sweet spot/i }).first()).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/trainings\/t-/);
    await expect(page.locator('#main-content')).toBeFocused();
    expect(problems.errors).toEqual([]);
  });

  test('a link followed right after a dialog closes is not lost', async ({
    page,
    problems,
    isMobile,
  }) => {
    test.skip(isMobile, 'same code on phones');
    const search = page.getByRole('combobox', { name: /^Search pages/ });
    await page.goto('/races');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(search).toBeFocused();
    // The step out of the dialog's history entry takes some 30 ms: longer here, to click within it.
    await page.evaluate(() => {
      const back = history.back.bind(history);
      history.back = () => void setTimeout(back, 300);
    });
    await page.keyboard.press('Escape');
    await expect(search).toHaveCount(0);
    await page.getByRole('link', { name: 'Goals', exact: true }).click();
    await expect(page).toHaveURL(/\/goals/);
    await page.goBack();
    await expect(page).toHaveURL(/\/races/);
    expect(problems.errors).toEqual([]);
  });

  test('theme and language are chosen with the arrows and stay after a reload', async ({
    page,
    problems,
    isMobile,
  }) => {
    await page.goto('/races');
    await page.goto('/goals');
    await openAccountEntry(page, 'Settings', isMobile);
    await page.getByRole('radio', { name: 'Dark' }).press('ArrowRight');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('radio', { name: 'English' }).press('ArrowRight');
    await expect(page).toHaveTitle('Objectifs – Koval');
    await page.reload();
    await expect(page).toHaveTitle('Objectifs – Koval');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    // The settings dialog left no step of its own behind.
    await page.goBack();
    await expect(page).toHaveURL(/\/races/);
    expect(problems.errors).toEqual([]);
  });

  test('an app is connected, imported from and disconnected', async ({
    page,
    problems,
    isMobile,
  }) => {
    // The sign-in opens in a second window, which has to reach the mock as well.
    const appApi = process.env['APP_API_URL'];
    if (appApi) {
      await page
        .context()
        .route(`${appApi}/**`, (route) =>
          route.continue({ url: route.request().url().replace(appApi, MOCK_API) }),
        );
    }
    await page.goto('/goals');
    await openAccountEntry(page, 'Connected apps', isMobile);
    await page.getByRole('button', { name: 'Connect Polar' }).press('Enter');
    await expect(page.getByText('Polar is now connected to Koval.')).toBeVisible();

    const importButton = page.getByRole('button', { name: /^Import/ }).first();
    await importButton.press('Enter');
    await expect(page.getByText(/^Polar: new activities: 3/)).toBeVisible();
    await expect(importButton).toBeFocused();
    await importButton.press('Enter');
    await expect(page.getByText(/^Polar: nothing new/)).toBeVisible();

    await page.getByRole('button', { name: 'Disconnect Polar' }).press('Enter');
    await page.getByTestId('confirm-dialog-confirm').press('Enter');
    await expect(page.getByRole('button', { name: 'Connect Polar' })).toBeFocused();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('people: clubs, coaching and groups', () => {
  const sessionCard = (page: Page, title: string) =>
    page.locator('app-session-card').filter({ hasText: title });
  const announced = (page: Page, text: string) =>
    expect(page.locator('[aria-live]').filter({ hasText: text }).first()).toBeAttached();
  const pickFirstWorkout = (page: Page) =>
    page.getByRole('listbox').getByRole('option').first().press('Space');
  /** The last button of a question is the one that does it. */
  const confirm = (page: Page) =>
    page.getByRole('alertdialog').getByRole('button').last().press('Enter');

  test('a visitor sees the agenda of a public club, joins it and signs up', async ({
    page,
    problems,
  }) => {
    await resetMockApi();
    await page.goto('/clubs');
    await page.getByRole('link', { name: /Liège Tri Club/ }).press('Enter');
    await expect(page.getByText('You are visiting this club.')).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Join Open evening' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Join club' }).press('Enter');
    await expect(page.getByRole('tab', { name: 'Chat' })).toBeVisible();
    await page.getByRole('button', { name: 'Join Open evening' }).press('Enter');
    await expect(page.getByRole('button', { name: 'Leave Open evening' })).toBeFocused();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Leave Open evening' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('a member gives up a full session, waits for a place and stops waiting', async ({
    page,
    problems,
  }) => {
    await resetMockApi();
    await page.goto('/clubs/c-1/sessions');
    const title = 'Saturday long ride';
    await page.getByRole('button', { name: `Leave ${title}` }).press('Enter');
    await confirm(page);
    await expect(page.getByRole('button', { name: `Join waitlist for ${title}` })).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(sessionCard(page, title)).toContainText('Waiting list #1');
    await page.reload();
    await expect(sessionCard(page, title)).toContainText('Waiting list #1');

    // Nothing to lose: no question this time.
    await page.getByRole('button', { name: `Leave waitlist for ${title}` }).press('Enter');
    await expect(page.getByRole('button', { name: `Join waitlist for ${title}` })).toBeFocused();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('a club coach copies a session, attaches a workout, takes it off and cancels', async ({
    page,
    problems,
  }) => {
    await resetMockApi();
    await page.goto('/clubs/c-1/sessions');
    const ride = sessionCard(page, 'Saturday long ride');
    await ride.getByRole('button', { name: /^More actions/ }).press('Enter');
    await page.getByRole('menuitem', { name: 'Copy to next week' }).press('Enter');
    await page.getByRole('button', { name: 'Show that week' }).press('Enter');
    await expect(ride).toContainText('0/3');

    await ride.getByTestId('session-toggle').press('Enter');
    await ride.getByRole('button', { name: 'Add workout' }).press('Enter');
    await pickFirstWorkout(page);
    await page.getByRole('button', { name: 'Add to session' }).press('Enter');
    const unlink = ride.getByRole('button', { name: /^Take .* off the session$/ });
    await unlink.press('Enter');
    await expect(unlink).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).press('Enter');
    await expect(unlink).toBeVisible();

    await ride.getByRole('button', { name: /^More actions/ }).press('Enter');
    await page.getByRole('menuitem', { name: /Cancel/ }).press('Enter');
    await page.getByTestId('btn-confirm-cancel').press('Enter');
    await expect(ride).toContainText('Cancelled');
    await announced(page, 'Saturday long ride is cancelled');
    expect(problems.errors).toEqual([]);
  });

  test('copying and cancelling a session can fail, be retried, and are done once', async ({
    page,
    problems,
  }) => {
    await resetMockApi();
    await page.goto('/clubs/c-1/sessions');
    const ride = sessionCard(page, 'Saturday long ride');
    const more = ride.getByRole('button', { name: /^More actions/ });
    const sent = { copy: 0, cancel: 0 };
    page.on('request', (request) => {
      if (request.method() === 'OPTIONS') return;
      if (request.url().endsWith('/duplicate')) sent.copy++;
      if (request.url().endsWith('/cancel')) sent.cancel++;
    });

    await failApi(page, '/duplicate');
    await more.press('Enter');
    await page.getByTestId('session-copy-btn').press('Enter');
    await expect(page.locator('.error-toast').first()).toBeVisible();
    await expect(more).toBeFocused();
    await restoreApi(page);

    // The server takes its time: the menu says the copy is on its way, and does not start another.
    let answer!: () => void;
    const waiting = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/duplicate', async (route) => {
      await waiting;
      await route.fallback();
    });
    await more.press('Enter');
    await page.getByTestId('session-copy-btn').press('Enter');
    await more.press('Enter');
    await expect(page.getByTestId('session-copy-btn')).toHaveText('Copying…');
    await page.getByTestId('session-copy-btn').press('Enter');
    answer();
    await expect(page.getByRole('button', { name: 'Show that week' })).toHaveCount(1);
    expect(sent.copy).toBe(2);
    await page.keyboard.press('Escape');

    await more.press('Enter');
    await page.getByTestId('session-cancel-btn').press('Enter');
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox').fill('Storm warning');
    await failApi(page, '/cancel');
    await page.getByTestId('btn-confirm-cancel').press('Enter');
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(dialog.getByRole('textbox')).toHaveValue('Storm warning');
    await restoreApi(page);
    await page.getByTestId('btn-confirm-cancel').dblclick();
    await expect(ride).toContainText('Cancelled');
    expect(sent.cancel).toBe(2);
    expect(problems.errors).toEqual([]);
  });

  test('a club owner approves a request, changes a role and keeps the club groups', async ({
    page,
    problems,
  }) => {
    await resetMockApi();
    await page.goto('/clubs/c-1/members');
    await page.getByRole('button', { name: 'Approve NewGull-14' }).press('Enter');
    await expect(page.getByTestId('member-row').filter({ hasText: 'NewGull-14' })).toBeVisible();

    const wren = page.getByTestId('member-row').filter({ hasText: 'RapidWren-88' });
    await wren.getByRole('button').press('Enter');
    await page.locator('[role^="menuitem"]').filter({ hasText: 'Coach' }).press('Enter');
    await expect(wren).toContainText('Coach');

    await page.getByTestId('group-create-input').fill('Climbers');
    await page.getByTestId('group-create-input').press('Enter');
    const deleteGroup = page.getByRole('button', { name: 'Delete group Climbers' });
    await expect(deleteGroup).toBeVisible();
    await page.reload();
    await deleteGroup.press('Enter');
    await confirm(page);
    await expect(deleteGroup).toHaveCount(0);
    await expect(page.locator('body')).not.toBeFocused();
    expect(problems.errors).toEqual([]);
  });

  test('a chat message that does not leave comes back, and is deleted after a question', async ({
    page,
    problems,
    isMobile,
  }) => {
    await resetMockApi();
    await page.goto('/clubs/c-1/chat');
    if (isMobile) await page.getByRole('button', { name: /Brussels Riders/ }).press('Enter');
    const field = page.getByRole('textbox', { name: 'Type a message…' });
    await field.fill('See you at 8');
    await failApi(page, '/messages');
    await field.press('Enter');
    await expect(page.locator('.error-toast').first()).toBeVisible();
    await expect(field).toHaveValue('See you at 8');
    await restoreApi(page);
    await field.press('Enter');
    await expect(field).toHaveValue('');

    await page.getByRole('button', { name: 'Edit your message: See you at 8' }).press('Enter');
    await expect(field).toBeFocused();
    await field.fill('See you at 9');
    await field.press('Enter');
    await page.getByRole('button', { name: 'Delete your message: See you at 9' }).press('Enter');
    await confirm(page);
    await expect(page.getByText('message deleted')).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('a member mutes a club chat, leaves it and comes back only by opening it', async ({
    page,
    problems,
    isMobile,
  }) => {
    await resetMockApi();
    await page.goto('/clubs/c-1/chat');
    const room = page.getByRole('button', { name: /Brussels Riders/ });
    const field = page.getByRole('textbox', { name: 'Type a message…' });
    const choose = async (name: string) => {
      await page.getByTestId('chat-more-btn').press('Enter');
      await page.getByRole('menuitem', { name, exact: true }).press('Enter');
    };
    if (isMobile) {
      await room.press('Enter');
      // The focus follows into the chat; a menu opened before that would close again.
      await expect(page.locator('.conversation')).toBeFocused();
    }
    await choose('Mute');
    await expect(page.getByText('This chat is muted').first()).toBeVisible();
    await choose('Unmute');
    await expect(page.getByText('This chat is no longer muted').first()).toBeVisible();

    await choose('Leave');
    await confirm(page);
    await expect(field).toHaveCount(0);
    await expect(room).toBeFocused();
    await page.reload();
    await expect(room).toBeVisible();
    await expect(field).toHaveCount(0);
    await room.press('Enter');
    await expect(field).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('a session gets one workout per club group, each taken off on its own', async ({
    page,
    problems,
  }) => {
    await resetMockApi();
    await page.goto('/clubs/c-1/sessions');
    const ride = sessionCard(page, 'Saturday long ride');
    await ride.getByTestId('session-toggle').press('Enter');
    for (const group of ['Tuesday intervals', 'Weekend endurance']) {
      await ride.getByRole('button', { name: 'Add workout' }).press('Enter');
      await pickFirstWorkout(page);
      await page.locator('#ta-link-group').selectOption({ label: group });
      await page.getByRole('button', { name: 'Add to session' }).press('Enter');
      await expect(
        ride.getByRole('button', { name: new RegExp(`^Take .* for ${group} off`) }),
      ).toBeVisible();
    }
    await ride.getByRole('button', { name: /^Take .* for Tuesday intervals off/ }).press('Enter');
    await expect(ride.getByRole('button', { name: /^Take .* off/ })).toHaveCount(1);
    expect(problems.errors).toEqual([]);
  });

  test('a coach moves a workout, reads a session and a plan, and back stays with the athlete', async ({
    page,
    problems,
  }) => {
    await resetMockApi({ rich: true });
    await page.goto('/coach?athleteId=u-2');
    const heading = page.getByRole('heading', { level: 1, name: 'BraveFalcon-7' });
    const tempo = page.locator('app-week-board .day').filter({ hasText: 'Tempo run' });
    await expect(tempo).toContainText('24');
    await tempo.getByRole('button', { name: /Tempo run/ }).press('Enter');
    await page.getByRole('button', { name: 'Move to another day' }).press('Enter');
    await page.getByRole('button', { name: 'Friday, December 25, 2026' }).press('Enter');
    await expect(tempo).toContainText('25');
    await expect(page.getByRole('button', { name: /on Thursday, December 24$/ })).toBeFocused();
    // The dialog leaves its own history entry with a step back, which must land before the next one.
    await page.waitForFunction(() => !history.state?.kovalModal);

    await page.getByRole('tab', { name: 'Sessions' }).press('Enter');
    await page.locator('[data-session]').first().press('Enter');
    const back = page.getByRole('button', { name: 'Back to sessions' });
    await expect(back).toBeFocused();
    await page.reload();
    await expect(back).toBeVisible();
    await page.goBack();
    await expect(page.locator('[data-session]').first()).toBeVisible();
    await expect(heading).toBeVisible();

    await page.getByRole('tab', { name: 'Plans' }).press('Enter');
    await page.getByRole('button', { name: /70\.3 build/ }).press('Enter');
    await expect(page.locator('app-plan-analytics-panel')).toContainText('402 / 380 TSS');
    expect(problems.errors).toEqual([]);
  });

  test('a club test: the open test survives a reload, a result is saved, back closes it', async ({
    page,
    problems,
  }) => {
    await resetMockApi();
    await page.goto('/clubs/c-1/tests');
    await page.getByTestId('test-card').first().press('Enter');
    await page.reload();
    await page.getByTestId('btn-record-own').press('Enter');
    await page.getByTestId('input-athlete-id').selectOption({ label: 'Myself' });
    await page.getByTestId('input-numeric').first().fill('320');
    await page.getByTestId('btn-save-result').press('Enter');
    await expect(page.getByRole('row').filter({ hasText: '320 W' })).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('test-card').first()).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('a coach opens an athlete, plans a workout, removes it and writes a note', async ({
    page,
    problems,
    isMobile,
  }) => {
    await resetMockApi({ rich: true });
    await page.goto('/coach');
    await page
      .getByTestId(isMobile ? 'compliance-row' : 'athlete-row')
      .filter({ hasText: 'QuietLynx-3' })
      .press('Enter');
    const heading = page.getByRole('heading', { level: 1, name: 'QuietLynx-3' });
    await expect(heading).toBeVisible();
    if (isMobile) await expect(heading).toBeFocused();

    await page.getByTestId('assign-btn').press('Enter');
    await pickFirstWorkout(page);
    await page.getByTestId('training-action-submit').press('Enter');
    const planned = page.locator('app-week-board').getByRole('button', { name: /^Planned/ });
    await expect(planned).toHaveCount(1);
    await planned.press('Enter');
    await page.getByTestId('coach-workout-remove').press('Enter');
    await confirm(page);
    await expect(planned).toHaveCount(0);

    await page.getByRole('tab', { name: 'Notes' }).press('Enter');
    await page.getByTestId('coach-note-draft').fill('Rest on Friday');
    await page.getByTestId('coach-note-add').press('Enter');
    await page.getByRole('button', { name: 'Delete note: Rest on Friday' }).press('Enter');
    await confirm(page);
    await expect(page.getByTestId('coach-note')).toHaveCount(0);
    await expect(page.locator('body')).not.toBeFocused();
    expect(problems.errors).toEqual([]);
  });

  test('a coach makes a group, fills it, plans for all of it and dissolves it', async ({
    page,
    problems,
  }) => {
    await resetMockApi({ rich: true });
    await page.goto('/groups');
    await page.getByTestId('new-group-btn').press('Enter');
    await page.getByTestId('group-name-input').fill('Masters');
    await page.getByTestId('group-name-input').press('Enter');
    const modal = page.getByTestId('group-athletes-modal');
    await modal.getByRole('button', { name: /BraveFalcon-7/ }).press('Enter');
    await page.getByTestId('group-athletes-submit').press('Enter');

    const group = page.getByTestId('group-card').filter({ hasText: 'Masters' });
    await expect(group).toContainText('BraveFalcon-7');
    await page.getByRole('button', { name: 'Assign workout to Masters' }).press('Enter');
    await pickFirstWorkout(page);
    await page.getByTestId('training-action-submit').press('Enter');
    await expect(page.getByText('Workout planned for 1 athlete')).toBeVisible();

    await group.getByTestId('group-more-btn').press('Enter');
    await page.getByTestId('group-delete-btn').press('Enter');
    await confirm(page);
    await expect(group).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('group-card').first()).toBeVisible();
    await expect(group).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('planning: calendar, builder, plans, goals and pacing', () => {
  test.beforeEach(() => resetMockApi({ rich: true }));

  /** The page always knows where the keyboard is. */
  const expectFocusKept = (page: Page) => expect(page.locator('body')).not.toBeFocused();

  test('a planned workout is skipped, brought back, moved, copied and removed', async ({
    page,
    problems,
  }) => {
    await page.goto('/calendar');
    const actions = page.getByRole('button', { name: /^More actions for CSS swim/ });
    const choose = async (item: RegExp) => {
      await actions.first().press('Enter');
      await page.getByRole('menuitem', { name: item }).press('Enter');
    };

    await choose(/^Skip/);
    await expect(page.locator('.error-toast-message', { hasText: 'skipped' })).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).press('Enter');
    await expectFocusKept(page);

    await choose(/^Move/);
    await page.getByRole('dialog').getByRole('button', { name: /Fri/ }).first().press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expectFocusKept(page);

    await choose(/^Copy/);
    await page.getByRole('dialog').getByRole('button', { name: /Mon/ }).last().press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await choose(/^Remove/);
    await failApi(page, '/api/schedule/');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).press('Enter');
    await expect(page.locator('.error-toast').first()).toBeVisible();
    await expect(actions.first()).toBeAttached();
    await expectFocusKept(page);
    expect(problems.errors).toEqual([]);
  });

  test('a workout is built, saved after a failure and planned', async ({ page, problems }) => {
    await page.goto('/trainings/new');
    await page.getByTestId('builder-template-VO2').press('Enter');
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue(/VO2max/);
    await expectFocusKept(page);
    await failApi(page, '/api/trainings');
    await page.getByTestId('builder-save').press('Enter');
    await expect(page.locator('.error-toast, [role="alert"]').first()).toBeVisible();
    await restoreApi(page);
    await page.getByTestId('builder-save').press('Enter');
    await expect(page).toHaveURL(/\/trainings\/(?!new)/);

    await page.getByRole('button', { name: 'Schedule', exact: true }).press('Enter');
    const planned = page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith('/api/schedule'),
    );
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^Schedule for/ })
      .press('Enter');
    await planned;
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('a plan goes from draft to calendar, pause, completion and deletion', async ({
    page,
    problems,
  }) => {
    const said = (text: string) => page.locator('.error-toast-message', { hasText: text });
    await page.goto('/plans/p-build');
    const workout = page.getByRole('button', { name: 'Actions for Sweet spot 3x12' }).first();
    await workout.press('Enter');
    await page.getByTestId('plan-move-after').press('Enter');
    await expect(workout).toBeFocused();

    await page.getByTestId('plan-activate').press('Enter');
    await page.getByTestId('plan-start-confirm').press('Enter');
    await expect(said('Plan activated')).toBeVisible();
    await expectFocusKept(page);

    const choose = async (item: string) => {
      await page.getByRole('button', { name: 'More actions', exact: true }).press('Enter');
      await page.getByRole('menuitem', { name: item }).press('Enter');
      await page.getByRole('alertdialog').getByRole('button', { name: item }).press('Enter');
    };
    await choose('Pause plan');
    await expect(said('Plan paused')).toBeVisible();
    await page.getByRole('button', { name: 'Resume plan' }).press('Enter');
    await page.getByTestId('plan-start-confirm').press('Enter');
    await expect(said('Plan resumed')).toBeVisible();
    await choose('Complete plan');
    await expect(said('Plan completed')).toBeVisible();
    await choose('Delete plan');
    await expect(page).toHaveURL(/\/plans$/);
    await expect(page.getByText('FTP build — 4 weeks')).toHaveCount(0);
    await expectFocusKept(page);
    expect(problems.errors).toEqual([]);
  });

  test('a race becomes a goal, and its pacing plan is saved once and opened again', async ({
    page,
    problems,
  }) => {
    await page.goto('/goals?raceId=r-4');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).press('Enter');
    await expect(page.getByText('Goal saved')).toBeVisible();

    await page.goto('/pacing?raceId=r-2&goalId=g-2');
    const generate = page.getByRole('button', { name: 'Generate pacing plan' });
    await expect(generate).toBeEnabled();
    await generate.press('Enter');
    await expect(page.getByTestId('pacing-results-title')).toBeFocused();
    const saves: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/api/pacing/plans')) saves.push(r.url());
    });
    await page.getByRole('button', { name: 'Save pacing plan' }).dblclick();
    await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible();
    expect(saves).toHaveLength(1);

    await page.reload();
    await page
      .getByRole('button', { name: /^Open · / })
      .first()
      .press('Enter');
    await expect(page.getByTestId('pacing-results-title')).toBeFocused();
    expect(problems.errors).toEqual([]);
  });

  test('the morning check-in is kept', async ({ page, problems }) => {
    await page.goto('/dashboard');
    await page.getByTestId('checkin-open').press('Enter');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: '4', exact: true })
      .first()
      .press('Enter');
    await page.getByTestId('checkin-save').press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('checkin-open')).toBeFocused();
    await page.reload();
    await expect(page.getByTestId('checkin-open')).toHaveText(/Edit/);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('analysis: activities, charts, thresholds and rides', () => {
  test.beforeEach(() => resetMockApi());

  /** The menu of the open activity. */
  async function activityMenu(page: Page, entry: RegExp | string): Promise<void> {
    await page.getByRole('button', { name: 'More actions', exact: true }).press('Enter');
    await page.getByRole('menuitem', { name: entry }).press('Enter');
  }

  test('an activity is added once after a failure, rated, linked, unlinked and deleted', async ({
    page,
    problems,
  }) => {
    await page.goto('/history');
    await page.getByRole('button', { name: 'Add an activity' }).press('Enter');
    await page.getByRole('menuitem', { name: 'Add manually' }).press('Enter');
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title').fill('Lunch run');
    await dialog.getByRole('button', { name: 'Run', exact: true }).press('Space');
    const save = dialog.getByRole('button', { name: 'Add activity' });
    await failApi(page, '/api/sessions');
    await save.press('Enter');
    await expect(dialog.getByRole('alert')).toBeVisible();
    await restoreApi(page);
    await save.dblclick();

    const title = page.getByRole('heading', { level: 1, name: 'Lunch run' });
    await expect(title).toBeFocused();
    const created = page.url();
    const rated = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok());
    // One Tab stop, then the arrows: 1 is focused, five steps on is 6.
    const effort = page.getByRole('radiogroup', { name: 'How hard did it feel?' });
    await expect(effort.locator('[role="radio"][tabindex="0"]')).toHaveCount(1);
    await effort.getByRole('radio').first().focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
    await expect(effort.getByRole('radio', { name: '6 out of 10, Somewhat hard' })).toBeFocused();
    await rated;
    await page.reload();
    await expect(effort.getByRole('radio', { checked: true })).toHaveAccessibleName(/^6 out of 10/);

    await activityMenu(page, 'Link to planned workout');
    await dialog.getByRole('button', { name: 'Link to this workout' }).press('Enter');
    await expect(page.getByText('Linked. The planned workout is marked')).toBeVisible();
    await activityMenu(page, 'Unlink from planned workout');
    await expect(page.getByText('Unlinked. The planned workout is back to do.')).toBeVisible();

    await activityMenu(page, 'Delete activity');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).press('Enter');
    await expect(page).not.toHaveURL(created);
    await expect(page.getByText('Lunch run')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('two activities of one day are linked and unlinked, and it is said each time', async ({
    page,
    problems,
  }) => {
    const day = new Date().toISOString().slice(0, 10);
    for (const [title, hour] of [
      ['Warm-up run', '06'],
      ['Race run', '07'],
    ]) {
      await fetch(`${MOCK_API}/api/sessions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title,
          sportType: 'RUNNING',
          totalDurationSeconds: 1800,
          completedAt: `${day}T${hour}:00:00Z`,
        }),
      });
    }
    await page.goto('/history');
    await page
      .getByRole('button', { name: /Race run/ })
      .first()
      .press('Enter');
    const other = page.getByRole('dialog').getByRole('button', { name: /Warm-up run/ });
    const save = page.getByRole('dialog').getByRole('button', { name: 'Save' });
    await activityMenu(page, 'Link activities');
    await other.press('Space');
    await save.press('Enter');
    await expect(page.getByRole('status').getByText('2 activities linked.')).toBeVisible();
    await activityMenu(page, 'Link activities');
    await expect(other).toHaveAttribute('aria-pressed', 'true');
    await other.press('Space');
    await save.press('Enter');
    await expect(
      page.getByRole('status').getByText('These activities are no longer linked.'),
    ).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('an activity opens on the essentials, a finding opens the section it is about', async ({
    page,
    problems,
  }) => {
    await page.goto('/history/s22');
    const head = (name: string) =>
      page.getByRole('button', { name: new RegExp(`^${name}`), expanded: true });
    await expect(head('Intensity')).toBeVisible();
    await expect(head('Laps')).toBeVisible();
    await expect(head('Power')).toHaveCount(0);
    await expect(head('Climbs')).toHaveCount(0);
    await page.getByRole('button', { name: /^1 climb/ }).press('Enter');
    await expect(head('Climbs')).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('a coach reads the form of an athlete, by name, and goes back to them', async ({
    page,
    problems,
  }) => {
    await resetMockApi({ rich: true });
    await page.goto('/pmc?athleteId=u-2');
    await expect(
      page.getByRole('heading', { level: 1, name: 'BraveFalcon-7’s form' }),
    ).toBeVisible();
    await expect(page.getByTestId('form-outlook')).toContainText(/Projected from \d+ planned/);
    await expect(page.locator('main')).not.toContainText(/\byours?\b/i);
    await page.getByRole('link', { name: 'Back to the athlete' }).press('Enter');
    await expect(page).toHaveURL(/\/coach\?athleteId=u-2&tab=pmc/);
    await expect(page.getByRole('heading', { name: 'BraveFalcon-7' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('the timeline of an activity is read minute by minute with the arrows', async ({
    page,
    problems,
  }) => {
    await page.goto('/history/s2');
    const timeline = page.locator('app-session-chart').getByRole('slider').first();
    await timeline.focus();
    await timeline.press('ArrowRight');
    const first = await timeline.getAttribute('aria-valuetext');
    await timeline.press('ArrowRight');
    await expect(timeline).not.toHaveAttribute('aria-valuetext', first ?? '');
    await timeline.press('Shift+ArrowRight');
    await expect(timeline).toHaveAttribute('aria-valuetext', /^Section from/);

    // The rest of a long list of laps: the button goes away, the focus goes on in the list.
    await page.getByRole('button', { name: /^Show all/ }).press('Enter');
    await expect(page.locator('app-intervals-panel button.row:focus')).toHaveCount(1);
    expect(problems.errors).toEqual([]);
  });

  test('the best 5 minutes are compared with another period by keyboard', async ({
    page,
    problems,
  }) => {
    await page.goto('/analytics/power');
    await page.getByRole('combobox', { name: /Compare/ }).selectOption('Previous period');
    const curve = page.locator('app-power-curve-plot').getByRole('slider');
    await curve.press('Home');
    await expect(curve).toHaveAttribute('aria-valuetext', /^5 s/);
    for (const point of ['15 s', '30 s', '1 min', '2 min', '5 min']) {
      await curve.press('ArrowRight');
      await expect(curve).toHaveAttribute('aria-valuetext', new RegExp(`^${point}`));
    }
    await expect(curve).toHaveAttribute('aria-valuetext', /^5 min: .*W.*Previous period \d+ W/);
    expect(problems.errors).toEqual([]);
  });

  test('a better FTP is used, the zones follow, and undo brings both back', async ({
    page,
    problems,
  }) => {
    await page.goto('/thresholds');
    const ftp = page.getByRole('textbox', { name: 'FTP', exact: true });
    await expect(ftp).toHaveValue('265');
    await page.getByRole('button', { name: 'Use 277 W' }).press('Enter');
    await expect(ftp).toHaveValue('277');
    await expect(page.getByText('0–152 W')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).press('Enter');
    await expect(ftp).toHaveValue('265');
    await expect(page.getByText('0–152 W')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('a ride is paused, resumed, ended early and found in the history', async ({
    page,
    problems,
  }) => {
    test.setTimeout(90_000); // the loading screen prepares the ride's world
    await page.goto('/active-session?demo=1');
    await startRide(page);
    await page.getByRole('button', { name: 'Pause' }).press('Enter');
    await page.getByRole('button', { name: 'Resume' }).press('Enter');
    await expectRideElapsedAtLeast(page, 2, 20_000);
    await page.getByRole('button', { name: /^End/ }).first().press('Enter');
    await page.getByRole('dialog').getByRole('button', { name: /Save/ }).press('Enter');
    await page.getByRole('link', { name: 'See the analysis' }).press('Enter');
    await expect(page).toHaveURL(/\/history\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sweet spot 3x12');
    expect(problems.errors).toEqual([]);
  });
});
