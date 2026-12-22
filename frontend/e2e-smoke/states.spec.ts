import type { Page } from '@playwright/test';
import { expect, failApi, failApiWith, resetMockApi, restoreApi, test } from './fixtures';

/**
 * "The server failed" must never read as "nothing yet": failed -> "Try again" -> content.
 * One `test.describe` per area; `failApi` / `restoreApi` live in fixtures.ts.
 */
test.beforeEach(() => resetMockApi());

test.describe('shared: notification centre', () => {
  test('a failed load offers to try again, and recovers', async ({ page, problems, isMobile }) => {
    await failApi(page, '/api/notifications');
    await page.goto('/dashboard');
    const bell = page.getByRole('button', { name: /^Notifications/ });
    await (isMobile ? bell.last() : bell.first()).click();
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    await expect(panel.getByText('No notifications yet')).toHaveCount(0);
    await expect(panel.getByTestId('load-error-retry')).toBeVisible();

    await restoreApi(page);
    await panel.getByTestId('load-error-retry').click();
    await expect(
      panel.getByRole('button', { name: /^New workout .*Sweet spot 3x12/ }),
    ).toBeVisible();
    await expect(panel.getByTestId('load-error-retry')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('shared: account, dialogs and invitations', () => {
  async function openFromPalette(page: Page, words: string): Promise<void> {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const search = page.getByRole('combobox');
    // Under load the first key press can land before the shell listens.
    await expect(async () => {
      if ((await search.count()) === 0) await page.keyboard.press('Control+k');
      await expect(search).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10000 });
    await search.fill(words);
    await page.keyboard.press('Enter');
  }

  test('the account did not load: the app says so and recovers', async ({ page, problems }) => {
    await failApi(page, '/api/auth/me');
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Koval cannot be reached' })).toBeVisible();

    await restoreApi(page);
    await page.locator('.app-unreachable').getByTestId('load-error-retry').click();
    await expect(page.getByRole('heading', { name: /Alex/ }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Koval cannot be reached' })).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('an invite code: missing, server down, then a pasted link', async ({ page, problems }) => {
    await page.goto('/dashboard');
    await openFromPalette(page, 'groups and clubs');
    const dialog = page.getByRole('dialog', { name: 'Groups and clubs' });
    const code = dialog.getByLabel('Code or link from your coach or club');
    const join = dialog.getByRole('button', { name: 'Join', exact: true }).first();
    await join.click();
    await expect(dialog.getByText('Enter the code first.')).toBeVisible();
    await expect(code).toBeFocused();

    await code.fill('https://koval.app/join/TRISQUAD');
    await failApi(page, '/api/coach/redeem-invite');
    await join.click();
    await expect(dialog.getByRole('alert')).toContainText('unavailable');
    await expect(dialog.getByText('This code does not work')).toHaveCount(0);

    await restoreApi(page);
    const sent = page.waitForRequest('**/api/coach/redeem-invite');
    await join.click();
    expect((await sent).postDataJSON()).toEqual({ code: 'TRISQUAD' });
    await expect(dialog.getByText('You joined the group.')).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('typed values are not lost by Escape or the back button', async ({ page, problems }) => {
    await page.goto('/dashboard');
    await openFromPalette(page, 'strava');
    const dialog = page.getByRole('dialog', { name: 'Connected apps' });
    await dialog.getByRole('button', { name: /own Nolio API app/ }).click();
    await dialog.getByLabel('Client ID').fill('my-app');
    const question = page.getByRole('alertdialog');
    await page.keyboard.press('Escape');
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(question).toHaveCount(0);
    await page.goBack();
    await expect(question).toBeVisible();
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog.getByLabel('Client ID')).toHaveValue('my-app');

    await dialog.getByRole('button', { name: 'Close' }).click();
    await question.getByRole('button', { name: 'Discard' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/dashboard/);
    expect(problems.errors).toEqual([]);
  });

  test('typed text counts even when Escape follows at once', async ({ page, problems }) => {
    await page.goto('/dashboard');
    await openFromPalette(page, 'strava');
    const dialog = page.getByRole('dialog', { name: 'Connected apps' });
    await dialog.getByRole('button', { name: /own Nolio API app/ }).click();
    await dialog.getByLabel('Client ID').evaluate((input: HTMLInputElement) => {
      input.focus();
      input.value = 'my-app';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    await page.getByRole('alertdialog').getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog.getByLabel('Client ID')).toHaveValue('my-app');
    expect(problems.errors).toEqual([]);
  });

  test('dialogs opened from the search open every time, not only the first', async ({
    page,
    problems,
  }) => {
    await page.goto('/dashboard');
    const dialogs = [
      ['strava', 'Connected apps'],
      ['groups and clubs', 'Groups and clubs'],
    ];
    for (const [words, name] of [...dialogs, ...dialogs, ...dialogs]) {
      await openFromPalette(page, words);
      const dialog = page.getByRole('dialog', { name });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Close' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    await expect(page).toHaveURL(/dashboard/);
    expect(problems.errors).toEqual([]);
  });

  test('/context: a failed load is not an endless skeleton', async ({ page, problems }) => {
    await failApi(page, '/api/context');
    await page.goto('/context');
    await expect(page.getByRole('main').getByTestId('load-error-retry')).toBeVisible();
    await restoreApi(page);
    await page.getByRole('main').getByTestId('load-error-retry').click();
    await expect(page.locator('app-context-editor')).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('analytics: pages and forms', () => {
  const pages = [
    { url: '/pmc', content: 'pmc-chart', failed: 'The form chart could not be loaded' },
    {
      url: '/analytics/power',
      content: 'power-headline',
      failed: 'Your power records could not be loaded',
    },
    {
      url: '/analytics/running',
      content: 'running-headline',
      failed: 'Your running analysis could not be loaded',
    },
    {
      url: '/analytics/explorer',
      content: 'explorer-headline',
      failed: 'Your activities could not be loaded',
    },
    { url: '/zones', content: 'zone-system', failed: 'Your zone systems could not be loaded' },
  ];

  for (const { url, content, failed } of pages) {
    test(`${url}: a failed load offers to try again, and recovers`, async ({ page, problems }) => {
      await failApi(page, 'all');
      await page.goto(url);
      await expect(page.getByRole('heading', { name: failed })).toBeVisible();

      await restoreApi(page);
      await page.getByTestId('load-error-retry').first().click();
      await expect(page.getByTestId(content).first()).toBeVisible();
      await expect(page.getByTestId('load-error-retry')).toHaveCount(0);
      expect(problems.errors).toEqual([]);
    });
  }

  test('thresholds: a wrong value and a failed save both keep what was typed', async ({
    page,
    problems,
  }) => {
    await page.goto('/thresholds');
    const ftp = page.locator('#ref-ftp');
    const bar = page.getByTestId('thresholds-save-bar');
    await ftp.fill('9000');
    // Saving from another sport comes back to the field to correct.
    await page.getByRole('radio', { name: 'Run' }).click();
    await bar.getByRole('button', { name: 'Save' }).click();
    await expect(ftp).toBeFocused();
    await expect(page.getByText('Type a value between 50 and 600 W.')).toBeVisible();

    await ftp.fill('290');
    await failApi(page, '/api/auth/settings');
    await bar.getByRole('button', { name: 'Save' }).click();
    await expect(bar.getByRole('alert')).toBeVisible();
    await expect(ftp).toHaveValue('290');

    await restoreApi(page);
    await bar.getByRole('button', { name: 'Save' }).click();
    await expect(bar).toBeHidden();
    await expect(ftp).toHaveValue('290');
    expect(problems.errors).toEqual([]);
  });

  test('a new zone system only exists once it is saved', async ({ page, problems }) => {
    await page.goto('/zones');
    const systems = page.getByTestId('zone-system');
    await expect(systems.first()).toBeVisible();
    const before = await systems.count();
    await page.getByRole('button', { name: 'New system' }).click();
    await page.getByRole('menuitem', { name: 'Running zones' }).click();
    const bar = page.getByTestId('zones-save-bar');
    await expect(bar).toContainText('Not created yet');
    await page.getByLabel('Name', { exact: true }).fill('');
    await bar.getByRole('button', { name: 'Create system' }).click();
    await expect(page.getByText('Give this system a name.')).toBeVisible();
    await bar.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('button', { name: 'Create system' })).toHaveCount(0);
    await expect(systems).toHaveCount(before);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('workouts: library, plans and builder', () => {
  const pages = [
    { url: '/trainings', failed: 'Your workouts could not be loaded', content: 'Sweet spot 3x12' },
    {
      url: '/trainings/t-sweet-spot',
      failed: 'This workout could not be opened',
      content: 'Sweet spot 3x12',
    },
    { url: '/plans', failed: 'Your plans could not be loaded', content: 'Winter FTP block' },
    {
      url: '/plans/p-active',
      failed: 'This plan could not be loaded',
      content: 'Winter FTP block',
    },
    {
      url: '/trainings/t-sweet-spot/edit',
      failed: 'This workout could not be opened',
      content: 'Save',
    },
  ];

  for (const { url, failed, content } of pages) {
    test(`${url}: a failed load offers to try again, and recovers`, async ({ page, problems }) => {
      await resetMockApi({ rich: true });
      await failApi(page, 'all');
      await page.goto(url);
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { name: failed }).first()).toBeVisible();

      await restoreApi(page);
      await main.getByTestId('load-error-retry').filter({ visible: true }).first().click();
      await expect(main.getByText(content).filter({ visible: true }).first()).toBeVisible();
      await expect(main.getByTestId('load-error-retry')).toHaveCount(0);
      expect(problems.errors).toEqual([]);
    });
  }

  test('a workout being built survives a failed save and a reload', async ({ page, problems }) => {
    await page.goto('/trainings/new');
    await page.locator('#builder-title').fill('Tuesday threshold');
    await page.locator('app-builder-shape-deck button').first().click();
    await failApi(page, '/api/trainings');
    await page.getByTestId('builder-save').click();
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    await expect(page.locator('#builder-title')).toHaveValue('Tuesday threshold');

    await restoreApi(page);
    await page.reload();
    await expect(page.getByTestId('builder-restored')).toBeVisible();
    await expect(page.locator('#builder-title')).toHaveValue('Tuesday threshold');
    await page.getByTestId('builder-save').click();
    await expect(page).toHaveURL(/\/trainings\/(?!new)/);
    expect(problems.errors).toEqual([]);
  });

  test('the AI plan questionnaire keeps the answers and says why no plan came', async ({
    page,
    problems,
  }) => {
    await page.goto('/plans');
    await page.getByTestId('plan-create-btn').click();
    await page.getByTestId('plan-create-ai').click();
    const next = page.getByTestId('plan-ai-next');
    await page.getByRole('radio', { name: 'Cycling' }).click();
    await page.getByRole('radio', { name: /Build an aerobic base/ }).click();
    await next.click();
    await page.locator('#ai-sessions').fill('');
    await next.click();
    await expect(page.locator('#ai-sessions')).toBeFocused();
    await page.locator('#ai-sessions').fill('4');
    await next.click();
    await page.getByRole('radio', { name: /Intermediate/ }).click();
    await next.click();

    const failure = page.getByTestId('plan-ai-failure');
    await failApiWith(page, 429, '/api/plans/ai/generate');
    await next.click();
    await expect(failure).toContainText('10 AI plans of the day');
    await restoreApi(page);
    await failApi(page, '/api/plans/ai/generate');
    await next.click();
    await expect(failure).toContainText('Your plan could not be generated');
    await restoreApi(page);
    await next.click();
    await expect(page.getByTestId('notation-intro')).toContainText('Mock plan');
    expect(problems.errors).toEqual([]);
  });
});

test.describe('goals: races, goals, pacing and assistants', () => {
  test('/goals: a failed load is not "no goal yet", and recovers', async ({ page, problems }) => {
    await failApi(page, '/api/goals');
    await page.goto('/goals');
    await expect(page.getByTestId('load-error-retry')).toBeVisible();
    await expect(page.locator('app-goal-list')).toHaveCount(0);

    await restoreApi(page);
    await page.getByTestId('load-error-retry').click();
    await expect(page.locator('app-goal-list')).toBeVisible();
    await expect(page.getByTestId('load-error-retry')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('/oauth-clients: a failed load is not "not connected yet"', async ({ page, problems }) => {
    await failApi(page, 'all');
    await page.goto('/oauth-clients');
    await expect(page.getByTestId('load-error-retry').first()).toBeVisible();
    await expect(page.getByText('Connect an assistant')).toHaveCount(0);
    await expect(page.getByText('No skills available')).toHaveCount(0);

    await restoreApi(page);
    await page.getByTestId('load-error-retry').first().click();
    await expect(page.getByRole('button', { name: 'Disconnect' }).first()).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('/races: a failed catalog offers to try again', async ({ page, problems }) => {
    await failApi(page, '/api/races');
    await page.goto('/races');
    await expect(page.getByTestId('load-error-retry')).toBeVisible();

    await restoreApi(page);
    await page.getByTestId('load-error-retry').click();
    await expect(page.locator('app-race-list-item').first()).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('/pacing: the race of the link failed to load, and recovers', async ({ page, problems }) => {
    await failApi(page, '/api/races/r-1');
    await page.goto('/pacing?raceId=r-1');
    await expect(page.getByRole('heading', { name: 'The race could not be loaded' })).toBeVisible();

    await restoreApi(page);
    await page.getByTestId('load-error-retry').click();
    await expect(page.locator('.race-title')).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('a goal that could not be saved keeps what was typed', async ({ page, problems }) => {
    await page.goto('/goals');
    await page.getByRole('button', { name: 'New goal' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Enter it myself' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.locator('#goal-title')).toBeFocused();
    await expect(dialog.getByText('Enter the name of the race.')).toBeVisible();

    await dialog.locator('#goal-title').fill('Corrida de Namur');
    await failApi(page, '/api/goals');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByRole('alert')).toBeInViewport();
    await expect(dialog.locator('#goal-title')).toHaveValue('Corrida de Namur');

    await restoreApi(page);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.locator('#goal-title')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('daily: dashboard and calendar', () => {
  const dialogOf = (page: Page) => page.getByRole('dialog').last();

  test('/dashboard: a server that is down is no empty account', async ({ page, problems }) => {
    await failApi(page, 'all');
    await page.goto('/dashboard');
    await expect(
      page.getByRole('heading', { name: 'Your dashboard could not be loaded' }),
    ).toBeVisible();
    await expect(page.getByText('Nothing planned yet')).toHaveCount(0);
    await expect(page.getByText('Get started with Koval')).toHaveCount(0);

    await restoreApi(page);
    await page.getByTestId('load-error-retry').click();
    await expect(page.getByRole('heading', { name: 'Sweet spot 3x12' })).toBeVisible();
    await expect(page.getByTestId('load-error-retry')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('/dashboard: what did load stays beside what did not', async ({ page, problems }) => {
    await failApi(page, '/api/schedule', '/api/wellness');
    await page.goto('/dashboard');
    await expect(
      page.getByRole('heading', { name: 'Your week could not be loaded' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Readiness' })).toBeVisible();
    await expect(page.getByText('Rest', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('checkin-open')).toHaveCount(0);

    await restoreApi(page);
    await page.getByTestId('checkin-retry').click();
    await expect(page.getByTestId('checkin-open')).toBeVisible();
    await page.getByTestId('load-error-retry').first().click();
    await expect(page.getByRole('heading', { name: 'Sweet spot 3x12' })).toBeVisible();
    await expect(page.getByTestId('load-error-retry')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('/calendar: failed, then in part, then whole', async ({ page, problems }) => {
    await failApi(page, '/api/schedule', '/api/sessions/calendar');
    await page.goto('/calendar');
    await expect(
      page.getByRole('heading', { name: 'Your calendar could not be loaded' }),
    ).toBeVisible();
    await expect(page.getByText('Rest day')).toHaveCount(0);

    await restoreApi(page);
    await failApi(page, '/api/schedule');
    await page.getByTestId('load-error-retry').click();
    await expect(page.getByTestId('calendar-missing')).toBeVisible();
    await expect(page.getByText('Rest day')).toHaveCount(0);

    await restoreApi(page);
    await page.getByTestId('load-error-retry').click();
    await expect(page.getByText('Sweet spot 3x12').first()).toBeVisible();
    await expect(page.getByTestId('calendar-missing')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('a check-in: nothing answered, a wrong number, server down', async ({ page, problems }) => {
    await page.goto('/dashboard');
    await page.getByTestId('checkin-open').click();
    const dialog = dialogOf(page);
    await page.getByTestId('checkin-save').click();
    await expect(dialog.getByText('Answer at least one question to save.')).toBeInViewport();

    const sleep = page.getByTestId('checkin-sleepHours');
    await sleep.fill('75');
    await page.getByTestId('checkin-save').click();
    await expect(sleep).toBeFocused();
    await expect(dialog.getByText('Enter a value between 0 and 24.')).toBeVisible();

    await sleep.fill('7.5');
    await failApi(page, '/api/wellness');
    await page.getByTestId('checkin-save').click();
    await expect(dialog.getByRole('alert')).toBeInViewport();
    await expect(sleep).toHaveValue('7.5');

    await restoreApi(page);
    await page.getByTestId('checkin-save').click();
    await expect(page.getByTestId('checkin-save')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('scheduling: no workout chosen, library down, server down', async ({ page, problems }) => {
    await page.goto('/calendar');
    await failApi(page, '/api/trainings');
    await page.locator('.day-add-inline:visible, .add-btn:visible').nth(4).click();
    const dialog = dialogOf(page);
    await expect(dialog.getByText('Your workouts could not be loaded')).toBeVisible();
    await expect(dialog.getByText('Your library is empty')).toHaveCount(0);

    await restoreApi(page);
    await dialog.getByTestId('load-error-retry').click();
    await expect(dialog.getByText('Recovery spin').first()).toBeVisible();
    const submit = dialog.getByRole('button', { name: /^Schedule for / });
    await submit.click();
    await expect(dialog.getByText('Choose a workout in the list.')).toBeInViewport();

    await dialog.getByText('Recovery spin').first().click();
    await failApi(page, '/api/schedule');
    await submit.click();
    await expect(dialog.getByRole('alert')).toBeInViewport();
    await expect(submit).toBeEnabled();

    await restoreApi(page);
    await submit.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText(/^Workout planned for /)).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('sessions: history, analysis and comparison', () => {
  const retry = (page: Page) => page.getByTestId('load-error-retry');

  test('an open activity: failed is not deleted, and it recovers', async ({ page, problems }) => {
    await failApi(page, '/api/sessions/s22', '/api/sessions/window');
    await page.goto('/history/s22');
    await expect(page.getByText('This activity could not be loaded')).toBeVisible();
    await expect(page.getByText('It may have been deleted', { exact: false })).toHaveCount(0);

    await restoreApi(page);
    await retry(page).last().click();
    await expect(page.getByRole('heading', { name: 'Sweet spot 3x12' })).toBeVisible();
    await expect(page.getByText('This activity could not be loaded')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('its recording: the summary stays, "Try again" brings the charts', async ({
    page,
    problems,
  }) => {
    await failApi(page, '/fit');
    await page.goto('/history/s22');
    await expect(page.getByRole('heading', { name: 'Sweet spot 3x12' })).toBeVisible();
    await expect(page.getByText('The recording could not be loaded')).toBeVisible();

    await restoreApi(page);
    await retry(page).click();
    await expect(page.getByRole('heading', { name: 'Intensity' })).toBeVisible();
    await expect(retry(page)).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('a comparison: server down, then two sessions side by side', async ({ page, problems }) => {
    await failApi(page, '/api/sessions/compare');
    await page.goto('/sessions/compare?ids=s22,s24');
    await expect(page.getByText('This comparison could not be loaded')).toBeVisible();

    await restoreApi(page);
    await retry(page).click();
    await expect(page.getByText('Reference').first()).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('adding by hand: no duration, then server down keeps the form', async ({
    page,
    problems,
  }) => {
    await page.goto('/history');
    await page.getByTestId('history-add-btn').click();
    await page.locator('.add-item').last().click();
    const dialog = page.getByRole('dialog', { name: 'Add an activity' });
    const title = dialog.getByLabel('Title');
    const save = dialog.getByRole('button', { name: 'Add activity' });
    await title.fill('Lunch run');
    await dialog.locator('input[name=hours]').fill('0');
    await save.click();
    await expect(dialog.getByText('Enter how long it lasted.')).toBeVisible();
    await expect(dialog.locator('input[name=hours]')).toBeFocused();

    await dialog.locator('input[name=hours]').fill('1');
    await failApi(page, '/api/sessions');
    await save.click();
    await expect(dialog.getByRole('alert')).toBeInViewport();
    await expect(title).toHaveValue('Lunch run');

    await restoreApi(page);
    await save.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Lunch run' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('sessions: home trainer', () => {
  test('rides to choose from: failed, then listed', async ({ page, problems }) => {
    await failApi(page, '/api/schedule', '/api/trainings');
    await page.goto('/active-session');
    await expect(page.getByText('Your next planned ride could not be loaded')).toBeVisible();
    await expect(page.getByText('Your workouts could not be loaded')).toBeVisible();
    await expect(page.getByText('Free ride').first()).toBeVisible();

    await restoreApi(page);
    await page.getByTestId('load-error-retry').first().click();
    await expect(page.getByRole('button', { name: 'Ride this workout' })).toBeVisible();
    await page.getByTestId('load-error-retry').click();
    await expect(page.getByTestId('load-error-retry')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('a ride that cannot be saved is kept, put aside and saved later', async ({
    page,
    problems,
  }) => {
    await page.addInitScript(() => localStorage.setItem('koval.liveSession.view', 'data'));
    await page.goto('/active-session?demo=1');
    await page.getByRole('button', { name: 'Start workout' }).click();
    await page.waitForTimeout(3500);
    await page.getByRole('button', { name: 'End ride' }).click();
    await failApi(page, '/api/sessions');
    await page.getByRole('button', { name: 'Save & sync' }).click();
    await expect(page.getByText('This ride is not saved yet')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Done', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Save later' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('This ride is not saved yet')).toHaveCount(0);

    // Its page shows it again.
    await page.goBack();
    await expect(page.getByText('This ride is not saved yet')).toBeVisible();
    await restoreApi(page);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Saved to your history')).toBeVisible();
    await page.getByRole('link', { name: 'See the analysis' }).click();
    await expect(page).toHaveURL(/\/history\/.+/);
    expect(problems.errors).toEqual([]);
  });

  test('a ride left unsaved is saved on the next visit, whatever is on screen', async ({
    page,
    problems,
  }) => {
    await page.addInitScript(() => localStorage.setItem('koval.liveSession.view', 'data'));
    await page.goto('/active-session?demo=1');
    await page.getByRole('button', { name: 'Start workout' }).click();
    await page.waitForTimeout(2500);
    await page.getByRole('button', { name: 'End ride' }).click();
    await failApi(page, '/api/sessions');
    await page.getByRole('button', { name: 'Save & sync' }).click();
    await expect(page.getByText('This ride is not saved yet')).toBeVisible();

    // Still no server on the next visit: it says so on any page, as a finished ride.
    await page.goto('/goals');
    await expect(page.getByText('This ride is not saved yet')).toBeVisible();

    await restoreApi(page);
    const saved = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/api/sessions'),
    );
    await page.goto('/history/s22');
    expect((await saved).ok()).toBe(true);
    await expect(page.getByRole('heading', { name: 'Sweet spot 3x12' }).first()).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('koval_live_session_v1')))
      .toBeNull();
    await expect(page).toHaveURL(/\/history\/s22/);
    await expect(page.getByRole('heading', { name: 'Sweet spot 3x12' }).first()).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('community: clubs, coaching and groups', () => {
  const PAGES = [
    { path: '/clubs', fails: '/api/clubs', never: 'No clubs yet', shows: 'Brussels Riders' },
    { path: '/groups', fails: '/api/coach', never: 'No groups yet', shows: 'Triathlon squad' },
    { path: '/coach', fails: '/api/coach', never: 'No athletes yet', shows: 'CalmHeron-12' },
    { path: '/clubs/c-1', fails: '/sessions', never: '0 sessions', shows: 'Evening recovery spin' },
    { path: '/clubs/c-1/members', fails: '/members', never: 'No members', shows: 'SteadyMoose-11' },
  ];
  for (const { path, fails, never, shows } of PAGES) {
    test(`${path}: failed, then loaded`, async ({ page, problems }) => {
      await resetMockApi({ rich: true });
      await failApi(page, fails);
      await page.goto(path);
      const main = page.locator('main');
      const retry = main.getByTestId('load-error-retry');
      await expect(retry.first()).toBeVisible();
      await expect(main.getByText(never)).toHaveCount(0);

      await restoreApi(page);
      while ((await retry.count()) > 0) {
        const left = await retry.count();
        await retry.first().click();
        await expect.poll(() => retry.count()).toBeLessThan(left);
      }
      await expect(main.getByText(shows).filter({ visible: true }).first()).toBeVisible();
      expect(problems.errors).toEqual([]);
    });
  }

  test('a group that cannot be saved keeps its form, and is saved on a second try', async ({
    page,
    problems,
  }) => {
    await resetMockApi({ rich: true });
    await page.goto('/groups');
    await page.getByRole('button', { name: 'New group' }).click();
    const dialog = page.getByRole('dialog', { name: 'New group' });
    const save = dialog.getByRole('button', { name: 'Create group' });
    await save.click();
    const name = dialog.getByLabel('Group name');
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute('aria-invalid', 'true');

    await name.fill('Track night');
    await failApi(page, '/api/groups');
    await save.click();
    await expect(dialog.getByRole('alert')).toBeInViewport();
    await expect(name).toHaveValue('Track night');

    await restoreApi(page);
    await save.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Track night' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('a done workout leads to its recorded session', async ({ page, problems }) => {
    await resetMockApi({ rich: true });
    await page.goto('/coach?athleteId=u-2');
    await page.getByTestId('schedule-row').first().click();
    await page.getByTestId('coach-workout-session').click();
    await expect(page.getByRole('button', { name: 'Back to sessions' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});
