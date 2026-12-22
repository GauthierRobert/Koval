import type { Page } from '@playwright/test';
import {
  expect,
  expectNoHorizontalOverflow,
  expectRideElapsedAtLeast,
  resetMockApi,
  startRide,
  test,
} from './fixtures';

const MOCK_API = process.env['MOCK_API_URL'] ?? 'http://localhost:8080';

test.describe('workout library', () => {
  test.beforeEach(() => resetMockApi());

  test('search narrows the list and clear filters restores it', async ({ page, problems }) => {
    await page.goto('/trainings');
    const items = page.locator('.history-item');
    await expect(items).toHaveCount(6);

    const search = page.getByPlaceholder('Search workouts');
    await search.fill('vo2');
    await expect(items).toHaveCount(1);

    await search.fill('no such workout');
    await expect(page.getByText('No workouts match your filters')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(items).toHaveCount(6);
    await expect(search).toHaveValue('');
    expect(problems.errors).toEqual([]);
  });

  test('filters live in a sheet and show as removable chips', async ({ page, problems }) => {
    await page.goto('/trainings');
    const items = page.locator('.history-item');
    await expect(items).toHaveCount(6);

    await page.getByRole('button', { name: 'Filters' }).click();
    const sheet = page.getByRole('dialog', { name: 'Filter workouts' });
    await sheet.getByRole('button', { name: 'Threshold', exact: true }).click();
    await sheet.getByRole('button', { name: 'Show 2 workouts' }).click();
    await expect(sheet).toBeHidden();
    await expect(items).toHaveCount(2);
    await expectNoHorizontalOverflow(page);

    await page.getByRole('button', { name: 'Remove filter Threshold' }).click();
    await expect(items).toHaveCount(6);

    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(items).toHaveCount(1);
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(items).toHaveCount(6);
    expect(problems.errors).toEqual([]);
  });

  test('a new workout can be built and saved', async ({ page, problems }) => {
    await page.goto('/trainings/new');
    const create = page.getByRole('button', { name: 'Create', exact: true });
    const title = page.getByLabel('Title', { exact: true });
    // Pressed too early: nothing is saved, the missing title gets the focus.
    await create.click();
    await expect(page).toHaveURL(/\/trainings\/new$/);
    await expect(title).toBeFocused();
    await expect(page.getByText('Add a title and at least one block to save')).toBeVisible();

    await title.fill('Smoke test tempo');
    await expect(page.getByText('Add at least one block to save')).toBeVisible();
    // A tap on a shape adds it at the end.
    await page.getByTestId('builder-shape-RAMP_UP').click();
    await page.getByTestId('builder-shape-INTERVALS').click();
    await expect(page.getByTestId('builder-reps')).toHaveText('5×');
    await page.getByRole('button', { name: 'More rounds' }).first().click();
    await expect(page.getByTestId('builder-reps')).toHaveText('6×');

    await expect(create).toBeEnabled();
    await create.click();
    await expect(page).toHaveURL(/\/trainings(\/|$)/);
    await page.goto('/trainings');
    await expect(page.locator('.history-item', { hasText: 'Smoke test tempo' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('dashboard getting started', () => {
  test.beforeEach(() => resetMockApi({ empty: true }));

  test('guides a new account and can be dismissed', async ({ page, problems }) => {
    await page.goto('/dashboard');
    const card = page.getByRole('region', { name: 'Get started with Koval' });
    await expect(card).toBeVisible();

    await card.getByRole('button', { name: /Connect Strava/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await card.getByRole('button', { name: 'Hide this checklist' }).click();
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#main-content')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Get started with Koval' })).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('is hidden for an established account', async ({ page, problems }) => {
    await resetMockApi();
    await page.goto('/dashboard');
    await expect(page.getByText('Sweet spot 3x12').first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Get started with Koval' })).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('connected apps', () => {
  test.beforeEach(() => resetMockApi({ empty: true }));

  test('groups providers, disables unconfigured ones and explains Zwift', async ({
    page,
    problems,
  }, testInfo) => {
    await page.goto('/dashboard');
    await page
      .getByRole('region', { name: 'Get started with Koval' })
      .getByRole('button', { name: /Connect Strava/ })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Connected apps' });
    await expect(dialog).toBeVisible();

    await expect(dialog.getByRole('heading', { name: 'Watches and bike computers' })).toBeVisible();
    // The mock API reports Garmin, COROS and Wahoo as not configured on the server.
    await expect(dialog.getByRole('button', { name: 'Connect Garmin' })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Connect COROS' })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Connect Wahoo' })).toHaveCount(0);
    await expect(dialog.getByText('Unavailable')).toHaveCount(3);
    await expect(dialog.getByRole('button', { name: 'Connect Polar' })).toBeVisible();
    // No shared Nolio app and no personal app yet: Nolio needs setup first.
    await expect(dialog.getByRole('button', { name: 'Connect Nolio' })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('connected-apps-top.png') });

    await expect(dialog.getByRole('button', { name: 'Connect Zwift' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'How to ride a workout in Zwift' }).click();
    await expect(dialog.getByText(/Documents\/Zwift\/Workouts/)).toBeVisible();

    await page.screenshot({ path: testInfo.outputPath('connected-apps.png'), fullPage: true });
    expect(problems.errors).toEqual([]);
  });
});

test.describe('dialogs', () => {
  test.beforeEach(() => resetMockApi());

  test('Escape closes the new goal dialog', async ({ page, problems }) => {
    await page.goto('/goals');
    await page
      .getByRole('button', { name: /New goal/ })
      .first()
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('keyboard focus moves into a dialog and stays there', async ({ page, problems }) => {
    await page.goto('/goals');
    await page
      .getByRole('button', { name: /New goal/ })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(
        true,
      );
    }
    expect(problems.errors).toEqual([]);
  });

  test('Escape closes the create club dialog', async ({ page, problems }) => {
    await page.goto('/clubs');
    await page
      .getByRole('button', { name: /Create club/ })
      .first()
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('calendar', () => {
  test.beforeEach(() => resetMockApi());

  test('flags yesterday’s unfinished workout as missed', async ({ page, problems, isMobile }) => {
    test.skip(isMobile, 'week grid assertions target the desktop layout');
    await page.goto('/calendar');
    await expect(page.locator('.status-badge--missed')).toHaveCount(1);
    await expect(page.locator('.status-badge--missed')).toHaveText(/missed/i);
    expect(problems.errors).toEqual([]);
  });

  test('drags a planned workout to another day', async ({ page, problems, isMobile }) => {
    test.skip(isMobile, 'drag and drop is a desktop gesture');
    await page.goto('/calendar');
    const card = page.locator('.workout-card', { hasText: 'Tempo run' });
    const target = page.locator('.day-column').nth(1);
    await expect(card).toHaveCount(1);
    await card.dragTo(target);
    await expect(target.locator('.workout-card', { hasText: 'Tempo run' })).toHaveCount(1);
    expect(problems.errors).toEqual([]);
  });

  test('skips a workout from the card menu', async ({ page, problems }) => {
    await page.goto('/calendar');
    const card = page.locator('.workout-card', { hasText: 'Tempo run' });
    await card.hover();
    await card.locator('[data-testid="btn-card-menu"]').click();
    await page.locator('[data-testid="btn-skip"]').click(); // the menu opens in an overlay
    await expect(card).toHaveAttribute('data-state', 'skipped');
    expect(problems.errors).toEqual([]);
  });

  test('a skip can be taken back', async ({ page, problems }) => {
    await page.goto('/calendar');
    const card = page.locator('.workout-card', { hasText: 'Tempo run' });
    await card.hover();
    await card.locator('[data-testid="btn-card-menu"]').click();
    await page.locator('[data-testid="btn-skip"]').click();
    await expect(card).toHaveAttribute('data-state', 'skipped');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(card).toHaveAttribute('data-state', 'missed');
    expect(problems.errors).toEqual([]);
  });

  test('a skip is saved at once, and can be taken back later', async ({ page, problems }) => {
    await page.goto('/calendar');
    const card = page.locator('.workout-card', { hasText: 'Tempo run' });
    const choose = async (item: string) => {
      await card.hover();
      await card.locator('[data-testid="btn-card-menu"]').click();
      await page.locator(`[data-testid="${item}"]`).click();
    };
    await choose('btn-skip');
    await expect(card).toHaveAttribute('data-state', 'skipped');
    await page.reload();
    await expect(card).toHaveAttribute('data-state', 'skipped');
    await choose('btn-unskip');
    await expect(card).not.toHaveAttribute('data-state', 'skipped');

    // The same from the workout itself, by keyboard: it stays open, ready to be moved.
    await choose('btn-skip');
    await expect(card).toHaveAttribute('data-state', 'skipped');
    await card.locator('.card-hit').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByTestId('detail-unskip').press('Enter');
    await expect(dialog.getByTestId('detail-skip')).toBeVisible();
    await expect(dialog.getByTestId('detail-unskip')).toHaveCount(0);
    await expect(dialog.locator(':focus')).toHaveCount(1);
    expect(problems.errors).toEqual([]);
  });

  test('removing a workout asks first', async ({ page, problems }) => {
    await page.goto('/calendar');
    const card = page.locator('.workout-card', { hasText: 'Tempo run' });
    await card.hover();
    await card.locator('[data-testid="btn-card-menu"]').click();
    await page.locator('[data-testid="btn-delete"]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
    await expect(card).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('today’s workout can be marked as done and rated from the dashboard', async ({
    page,
    problems,
  }) => {
    await page.goto('/dashboard');
    await page.getByTestId('focus-complete').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByTestId('feedback-feeling-4').click();
    await dialog.getByTestId('feedback-save').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('focus-complete')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('joins a club session from the calendar', async ({ page, problems, isMobile }) => {
    test.skip(isMobile, 'week grid assertions target the desktop layout');
    await page.goto('/calendar');
    // Monday's session is over: nothing to join any more.
    const past = page.locator('.workout-card--club-session', { hasText: 'Track intervals' });
    await expect(past).toBeVisible();
    await expect(past.locator('[data-testid="btn-join-club-session"]')).toHaveCount(0);
    const card = page.locator('.workout-card--club-session', { hasText: 'Sunday easy run' });
    await card.locator('[data-testid="btn-join-club-session"]').click();
    await expect(card.locator('[data-testid="btn-cancel-club-session"]')).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('month view opens a day on phones', async ({ page, problems, isMobile }) => {
    test.skip(!isMobile, 'the day agenda only exists on phones');
    await page.goto('/calendar');
    await page.locator('[data-testid="view-selector-month"]').click();
    await page.locator('.month-cell:not(.other-month)').first().locator('.cell-tap').click();
    await expect(page.locator('.agenda h2')).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('command palette', () => {
  test.beforeEach(() => resetMockApi());

  test('navigates to a destination by keyword', async ({ page, problems, isMobile }) => {
    test.skip(isMobile, 'keyboard shortcut is desktop-only');
    await page.goto('/dashboard');
    await expect(page.locator('#main-content')).toBeVisible();
    await expect(page.locator('app-nav')).toBeVisible();
    // Retry the shortcut until the palette opens: under load the first keypress can land
    // before the shell's keyboard listener is attached.
    const dialog = page.getByRole('dialog');
    await expect(async () => {
      if ((await dialog.count()) === 0) await page.keyboard.press('Control+k');
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10000 });
    const input = page.getByPlaceholder(/search/i).last();
    await input.fill('volume');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/pmc$/);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('scheduling from the calendar', () => {
  test.beforeEach(() => resetMockApi());

  test('the day "+" opens on existing workouts and schedules one', async ({
    page,
    problems,
    isMobile,
  }) => {
    test.skip(isMobile, 'week grid assertions target the desktop layout');
    await page.goto('/calendar');
    await page.locator('.add-btn').nth(5).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('[data-testid="tab-select"]')).toHaveClass(/active/);
    await dialog.getByText('Recovery spin').first().click();
    await dialog.getByRole('button', { name: /^Schedule for / }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const recoverySpin = page.getByText('Recovery spin', { exact: true });
    await expect(page.locator('.workout-card').filter({ has: recoverySpin })).toHaveCount(2);
    expect(problems.errors).toEqual([]);
  });

  test('the workout detail never shows a raw user id', async ({ page, problems, isMobile }) => {
    test.skip(isMobile, 'week grid assertions target the desktop layout');
    await page.goto('/calendar');
    await page.locator('.workout-card', { hasText: 'Sweet spot' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Planned');
    await expect(dialog).not.toContainText('u-me');
    expect(problems.errors).toEqual([]);
  });
});

test.describe('notifications', () => {
  test.beforeEach(() => resetMockApi());

  test('the panel lists notifications and closes on Escape', async ({
    page,
    problems,
    isMobile,
  }) => {
    await page.goto('/dashboard');
    await expect(page.locator('#main-content')).toBeVisible();
    const name = 'Notifications, 1 unread';
    const trigger = page.getByRole('button', { name, exact: true });
    await (isMobile ? trigger.last() : trigger.first()).click();
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    await expect(panel).toContainText(/New workout.*Sweet spot 3x12/);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('French locale', () => {
  test.beforeEach(() => resetMockApi());

  test('workout types and sports are translated', async ({ page, problems }) => {
    await page.addInitScript(() => localStorage.setItem('lang', 'fr'));
    await page.goto('/trainings');
    await page.getByRole('button', { name: 'Filtres' }).click();
    await expect(page.getByRole('button', { name: 'Seuil', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Fermer' }).click();
    await expect(page.locator('.history-item', { hasText: 'Recovery spin' })).toContainText(
      /récupération/i,
    );
    expect(problems.errors).toEqual([]);
  });
});

test.describe('training plans', () => {
  test.beforeEach(() => resetMockApi());

  test('the create dialog says what is missing and asks before losing what was typed', async ({
    page,
    problems,
    isMobile,
  }) => {
    await page.goto('/plans');
    await page
      .getByRole('button', { name: /New plan/ })
      .first()
      .click();
    await page.getByTestId('plan-create-manual').click();
    const dialog = page.getByRole('dialog', { name: 'Create training plan' });
    const title = dialog.locator('#plan-title');
    // Phones: no keyboard over the dialog before it was read.
    if (!isMobile) await expect(title).toBeFocused();
    await dialog.getByRole('button', { name: 'Create plan' }).click();
    await expect(dialog).toContainText('Give the plan a title');
    await expect(title).toBeFocused();

    await title.fill('Base block');
    await page.keyboard.press('Escape');
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText('Discard your changes?');
    await question.getByTestId('confirm-dialog-confirm').click();
    await expect(dialog).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('activity list', () => {
  test.beforeEach(() => resetMockApi());

  test('the Add menu imports past Strava activities', async ({ page, problems }) => {
    await page.addInitScript(() => localStorage.setItem('koval.history.listHidden', '0'));
    await page.goto('/history');
    await page.getByTestId('history-add-btn').click();
    const menu = page.getByRole('menu', { name: 'Add an activity' });
    await expect(menu.getByText('Import from Strava')).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /Upload a FIT file/ })).toBeVisible();
    await menu.getByRole('menuitem', { name: 'Last month' }).click();
    await expect(menu).toBeHidden();
    await expect(
      page.getByText(/Imported \d+ activities from Strava|Already up to date/),
    ).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('row actions sit behind a menu and filters show their count', async ({ page, problems }) => {
    await page.addInitScript(() => localStorage.setItem('koval.history.listHidden', '0'));
    await page.goto('/history');
    const row = page.getByTestId('session-item').first();
    await expect(row).toBeVisible();
    await row.getByTestId('row-more-btn').click();
    await expect(page.getByRole('menuitem', { name: 'Download .FIT' })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByTestId('history-filters-btn').click();
    const dialog = page.getByRole('dialog', { name: 'Filter activities' });
    await dialog.getByRole('button', { name: 'This year' }).click();
    // "Done" until the filtered list is there, then what the button leads to.
    await dialog.getByRole('button', { name: /^Show \d+\+? activities$/ }).click();
    await expect(page.getByTestId('history-filters-btn')).toContainText('1');
    await expectNoHorizontalOverflow(page);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('club sessions', () => {
  test.beforeEach(() => resetMockApi());

  test('a member opens a session, joins it, and can undo leaving', async ({ page, problems }) => {
    await page.goto('/clubs/c-1');
    const card = page.locator('app-session-card', {
      has: page.getByRole('button', { name: /^Join / }),
    });
    const title = await card.first().getByTestId('session-toggle').innerText();
    const session = page.locator('app-session-card', { hasText: title }).first();

    // Tapping anywhere on the row opens the session, never another page.
    await session.getByTestId('session-toggle').click();
    await expect(session.getByTestId('session-toggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(page).toHaveURL(/\/clubs\/c-1/);

    await session.getByRole('button', { name: /^Join / }).click();
    await session.getByRole('button', { name: /^Leave / }).click();
    await expect(page.getByText(`You left ${title}`)).toBeVisible();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(session.getByRole('button', { name: /^Leave / })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});

// The gazette UI is hidden until further notice (no club tab); re-enable with the tab.
test.describe.skip('club gazette', () => {
  test.beforeEach(() => resetMockApi());

  test('a session recap must pick one of the member’s sessions before publishing', async ({
    page,
    problems,
    isMobile,
  }) => {
    test.skip(isMobile, 'three-column composer is exercised on desktop');
    await page.goto('/clubs/c-1');
    await page.getByRole('tab', { name: 'Gazette' }).click();
    await page
      .getByRole('button', { name: /Contribute to draft/ })
      .first()
      .click();
    await page.getByRole('button', { name: /Session recap/ }).click();
    await page.locator('textarea').first().fill('Great ride with the crew!');
    const publish = page.getByRole('button', { name: 'Publish', exact: true });
    await expect(publish).toBeDisabled();
    await expect(page.locator('#gazette-publish-hint')).toHaveText('Choose the session to publish');
    const picker = page.getByLabel('Club session');
    // Only the sessions this member joined in the edition's period are offered (plus the
    // placeholder): Saturday group ride and Saturday long ride, not Track intervals.
    await expect(picker.locator('option')).toHaveCount(3);
    await expect(picker).toContainText('Saturday group ride');
    await expect(picker).not.toContainText('Track intervals');
    await picker.selectOption({ index: 1 });
    await expect(publish).toBeEnabled();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('race catalog', () => {
  test.beforeEach(() => resetMockApi());

  test('a goal search with no match offers to add the race, pre-filled', async ({
    page,
    problems,
  }) => {
    await page.goto('/goals');
    await page
      .getByRole('button', { name: /New goal/ })
      .first()
      .click();
    await page.getByRole('dialog').getByLabel(/race/i).fill('Nowhere Gran Fondo');
    await page.getByRole('link', { name: 'add it to the race catalog' }).click();
    await expect(page).toHaveURL(/\/races$/);
    await expect(page.locator('.rp-create-input')).toHaveValue('Nowhere Gran Fondo');
    expect(problems.errors).toEqual([]);
  });

  test('the list and the map share one set of filters, and a pin opens its race', async ({
    page,
    problems,
  }) => {
    await page.goto('/races');
    // Every sport and country first: nothing is filtered without saying so.
    await expect(page.locator('app-race-list-item')).toHaveCount(4);
    // Every sport is shown whole, phones included: none hides behind a sideways scroll.
    for (const sport of await page.locator('.sport').all()) {
      await expect(sport).toBeInViewport({ ratio: 1 });
    }
    await page.getByRole('radio', { name: 'Triathlon' }).click();
    await expect(page.locator('app-race-list-item')).toHaveCount(2);

    // Phones show the list or the map; desktops show both.
    const mapView = page.getByRole('radio', { name: 'Map' });
    const phone = await mapView.isVisible();
    if (phone) await mapView.click();
    await expect(page.locator('.race-map__pin--sport')).toHaveCount(2);
    await page.getByRole('radio', { name: 'All sports' }).click();
    await expect(page.locator('.race-map__pin--neutral')).toHaveCount(4);

    await page.locator('.race-map__pin[aria-label="Triathlon de Namur"]').click();
    await expect(page.getByRole('heading', { name: 'Triathlon de Namur' })).toBeVisible();
    if (phone) await page.keyboard.press('Escape');
    await page.locator('.race-map__pin[aria-label="20 km de Bruxelles"]').dispatchEvent('click');
    await expect(page.getByRole('heading', { name: '20 km de Bruxelles' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('a race opens its briefing, whose gear checklist survives a reload', async ({
    page,
    problems,
  }) => {
    await page.goto('/races');
    // Scoped to the list: the map pin of the race is a button with the same name.
    await page
      .locator('app-race-results')
      .getByRole('button', { name: /Ironman 70.3 Westfriesland/ })
      .click();
    await page.getByRole('link', { name: 'Briefing' }).first().click();
    await expect(page).toHaveURL(/\/races\/r-1\/briefing$/);
    await expect(page.getByRole('heading', { name: 'Ironman 70.3 Westfriesland' })).toBeVisible();
    await expect(page.getByText('Main climb')).toBeVisible();

    await page.getByText('Wetsuit', { exact: true }).click();
    await expect(page.getByRole('checkbox', { name: 'Wetsuit' })).toBeChecked();
    await expect(page.getByText(/1 of \d+ packed/)).toBeVisible();
    await page.reload();
    await expect(page.getByRole('checkbox', { name: 'Wetsuit' })).toBeChecked();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('coach invite link', () => {
  test.beforeEach(() => resetMockApi());

  test('asks before joining, then points to the calendar', async ({ page, problems }) => {
    await page.goto('/join/ABC123');
    await expect(page.getByRole('heading', { name: 'Join your coach' })).toBeVisible();
    await expect(page.getByText('ABC123')).toBeVisible();
    await page.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(page.getByRole('heading', { name: "You're in!" })).toBeVisible();
    await page.getByRole('button', { name: 'Open my calendar' }).click();
    await expect(page).toHaveURL(/\/calendar$/);
    expect(problems.errors).toEqual([]);
  });

  test('explains an invite that can no longer be used', async ({ page, problems }) => {
    await page.goto('/join/EXPIRED');
    await page.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(page.locator('.join-card [role="alert"]')).toContainText(
      'This invite code has expired. Ask for a new one.',
    );
    // The rejected redemption is the scenario under test, not a problem.
    const unexpected = problems.errors.filter((e) => !e.includes('/api/coach/redeem-invite'));
    expect(unexpected).toEqual([]);
    problems.errors.length = 0;
  });
});

test.describe('activity import', () => {
  test.beforeEach(() => resetMockApi());

  test('a FIT file opens its analysis on the date it was recorded, once', async ({
    page,
    problems,
    isMobile,
  }) => {
    test.skip(isMobile, 'list + analysis side by side is a desktop layout');
    // Real recording shared with the backend tests (Playwright runs from frontend/).
    const fit = `${process.cwd()}/../backend/src/test/resources/fit/morning_run_strava.fit`;
    await page.goto('/history');
    // Desktop opens the latest activity first (a new route instance); upload after that.
    await expect(page).toHaveURL(/\/history\/s\d+/);
    await page.locator('[data-testid="fit-upload-input"]').setInputFiles(fit);
    // Parse + save + FIT upload + refresh can take a moment under a full parallel run.
    await expect(page).toHaveURL(/\/history\/s-new-/, { timeout: 15000 });
    await expect(page.getByText('Sunday, May 31, 2026').first()).toBeVisible();

    await page.locator('[data-testid="fit-upload-input"]').setInputFiles(fit);
    await expect(page.locator('.import-error')).toContainText('already in your history');
    // The rejected re-upload is the scenario under test, not a problem.
    const unexpected = problems.errors.filter(
      (e) => !e.includes('400 POST') || !e.includes('/api/sessions'),
    );
    expect(unexpected).toEqual([]);
    problems.errors.length = 0;
  });
});

// The gazette UI is hidden until further notice (no club tab); re-enable with the tab.
test.describe.skip('club gazette reader', () => {
  test.beforeEach(() => resetMockApi());

  test('members can comment on a published edition', async ({ page, problems }) => {
    await page.goto('/clubs/c-1');
    await page.getByRole('tab', { name: 'Gazette' }).click();
    await page.locator('[class*="edition"]', { hasText: /#11/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Comments (0)' })).toBeVisible();
    const post = page.getByRole('button', { name: 'Post comment' });
    await expect(post).toBeDisabled();
    await page.getByLabel('Your comment').fill('Nice edition!');
    await page.keyboard.press('Control+Enter');
    await expect(page.getByText('Nice edition!')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Comments (1)' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('live session (simulated trainer)', () => {
  // The loading screen prepares the ride's world: about 10 s on a CPU-only (SwiftShader) runner.
  test.describe.configure({ timeout: 90_000 });
  test.beforeEach(() => resetMockApi());

  test('records a ride, shows the device manager and saves on stop', async ({ page, problems }) => {
    // ?demo=1 loads the first cycling workout and turns on simulated sensor data.
    await page.goto('/active-session?demo=1');
    // Start opens the loading screen; once the world is there the ride is on the full screen.
    await startRide(page);
    // The frame-time readout is for ?perf=1 only.
    await expect(page.locator('.perf-readout')).toHaveCount(0);
    // The game's HUD carries the live numbers.
    await expectRideElapsedAtLeast(page, 3, 20_000);
    await expect(page.locator('.power-value')).not.toHaveText(/^\s*0\s*$/);

    await page.getByRole('button', { name: 'Devices' }).click();
    const dialog = page.getByRole('dialog', { name: 'Devices' });
    await expect(
      dialog.getByLabel('Simulate a smart trainer and heart-rate strap (no hardware)'),
    ).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    await page.getByRole('button', { name: 'End ride' }).click();
    const save = page.waitForRequest(
      (r) => r.method() === 'POST' && /\/api\/sessions$/.test(r.url()),
    );
    await page.getByRole('button', { name: 'Save & sync' }).click();
    const body = (await save).postDataJSON();
    expect(body.totalDurationSeconds).toBeGreaterThanOrEqual(3);
    expect(body.avgPower).toBeGreaterThan(0);
    await expect(page.getByText('Saved to your history')).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test("offers today's planned ride first; riding it links the session", async ({
    page,
    problems,
  }) => {
    await page.goto('/active-session');
    await page.getByRole('button', { name: 'Ride this workout' }).click();
    // Nothing is paired yet: the device manager opens by itself (and covers the page).
    const devices = page.getByRole('dialog', { name: 'Devices' });
    await devices.getByLabel('Simulate a smart trainer and heart-rate strap (no hardware)').check();
    await devices.getByRole('button', { name: 'Done' }).click();
    await startRide(page);
    await expectRideElapsedAtLeast(page, 3, 20_000);
    await page.getByRole('button', { name: 'End ride' }).click();
    const save = page.waitForRequest(
      (r) => r.method() === 'POST' && /\/api\/sessions$/.test(r.url()),
    );
    await page.getByRole('button', { name: 'Save & sync' }).click();
    expect((await save).postDataJSON().scheduledWorkoutId).toBeTruthy();
    await expect(page.getByText('Ended early')).toBeVisible();
    await page.getByRole('link', { name: 'See the analysis' }).click();
    await expect(page).toHaveURL(/\/history\/.+/);
    expect(problems.errors).toEqual([]);
  });

  test('picks where the ride starts: a region, a famous climb, a place on the map', async ({
    page,
    problems,
  }) => {
    await page.goto('/active-session?demo=1');
    const by = page.getByRole('radiogroup', { name: 'Choose the start from' });
    await by.getByRole('radio', { name: 'Regions' }).click();
    await page.getByRole('radio', { name: /Lake Como/ }).click();
    await expect(page.getByText('Start from Como')).toBeVisible();
    await by.getByRole('radio', { name: 'Famous climbs' }).click();
    await page.getByRole('button', { name: /Trouée d'Arenberg/ }).click();
    await expect(page.getByText('Start from Wallers')).toBeVisible();
    // The map: one Tab stop, Enter starts from the focused place; it zooms in and out.
    await by.getByRole('radio', { name: 'Map' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    const map = page.getByRole('group', { name: /pick a place to start from/ });
    await map.getByRole('button', { name: 'Orchies' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Start from Orchies')).toBeVisible();
    await page.getByRole('button', { name: 'Zoom out' }).click();
    // What the world keeps for the rider: nothing met yet, and the career.
    await page.getByRole('button', { name: 'Wonders' }).click();
    await expect(page.getByText('0 of 8')).toBeVisible();
    await page.getByRole('button', { name: 'Career' }).click();
    await expect(page.getByText('Level 1')).toBeVisible();
    await startRide(page);
    expect(problems.errors).toEqual([]);
  });

  test('rides in another season and relights the world at dusk', async ({ page, problems }) => {
    // ?season=autumn shows the autumn colours whatever the date.
    await page.goto('/active-session?demo=1&perf=1&season=autumn');
    await startRide(page);
    await expect(page.locator('.perf-readout')).toContainText(/\d+ fps/, { timeout: 30_000 });
    const shots = process.env['GAME_SHOTS'];
    if (shots) await page.screenshot({ path: `${shots}/ride-autumn.png` });
    await page.getByRole('button', { name: 'Game settings' }).first().click();
    await page.getByLabel('Time of day').selectOption('dusk');
    await page.keyboard.press('Escape');
    // Still drawing after the change of light (everything is baked again for it).
    await page.waitForTimeout(1500);
    await expect(page.locator('.perf-readout')).toContainText(/\d+ fps/, { timeout: 30_000 });
    if (shots) await page.screenshot({ path: `${shots}/ride-autumn-dusk.png` });
    expect(problems.errors).toEqual([]);
  });

  test('shows the frame-time readout with ?perf=1', async ({ page, problems }) => {
    // The painting, whatever the machine: a computer with a graphics card would draw in 3D.
    await page.goto('/active-session?demo=1&perf=1&picture=painting');
    await startRide(page);
    // One report a second: frames a second, the tier, the canvas and where it is drawn.
    await expect(page.locator('.perf-readout')).toContainText(/\d+ fps/, { timeout: 30_000 });
    await expect(page.locator('.perf-readout')).toContainText(/low|medium|high|ultra/);
    await expect(page.locator('.perf-readout')).toContainText(/webgpu/);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('form, power and thresholds', () => {
  test.beforeEach(() => resetMockApi());

  test('the old analytics routes land on the merged pages', async ({ page, problems }) => {
    await page.goto('/analytics/records');
    await expect(page).toHaveURL(/\/analytics\/power$/);
    await page.goto('/physiology');
    await expect(page).toHaveURL(/\/thresholds$/);
    await page.goto('/analytics/reference-values');
    await expect(page).toHaveURL(/\/thresholds$/);
    expect(problems.errors).toEqual([]);
  });

  test('form shows today and the three outlook cards', async ({ page, problems }) => {
    await page.goto('/pmc');
    await expect(page.getByTestId('form-zone')).toBeVisible();
    await expect(page.getByTestId('pmc-chart')).toBeVisible();
    for (const id of ['form-outlook', 'form-ramp', 'form-load']) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
    const oneYear = page.getByTestId('pmc-chart').getByRole('radio', { name: '1 year' });
    await oneYear.click();
    await expect(oneYear).toHaveAttribute('aria-checked', 'true');
    expect(problems.errors).toEqual([]);
  });

  test('power lists records, selects a duration and proposes an FTP', async ({
    page,
    problems,
  }) => {
    await page.goto('/analytics/power');
    await expect(page.getByTestId('power-headline')).toContainText('new bests');
    await expect(page.getByTestId('record-card')).toHaveCount(12);
    await page.getByTestId('record-card').filter({ hasText: '5 min' }).getByRole('button').click();
    await expect(page.getByTestId('power-curve-tooltip')).toContainText('5 min');

    const suggestion = page.getByTestId('ftp-suggestion');
    await expect(suggestion).toContainText('277 W');
    await suggestion.getByRole('link').click();
    await expect(page).toHaveURL(/\/thresholds\?ftp=277$/);
    await expect(page.locator('#ref-ftp')).toHaveValue('277');
    expect(problems.errors).toEqual([]);
  });

  test('editing a threshold updates the zones before saving', async ({ page, problems }) => {
    await page.goto('/thresholds');
    const firstZone = page.getByTestId('zone-row').first();
    await expect(page.getByTestId('zone-row')).toHaveCount(7);
    await expect(firstZone).toContainText('146 W');

    await page.locator('#ref-ftp').fill('300');
    await expect(firstZone).toContainText('165 W');
    const bar = page.getByTestId('thresholds-save-bar');
    await expect(bar).toBeVisible();
    await bar.getByRole('button', { name: 'Save' }).click();
    await expect(bar).toBeHidden();
    await expect(page.getByText('Saved')).toBeVisible();

    await page.getByRole('radio', { name: 'Run' }).click();
    await expect(page.getByTestId('zone-row')).toHaveCount(5);
    const pace = page.locator('#ref-threshold-pace');
    await pace.fill('4:75');
    await pace.blur();
    await expect(pace).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Type the pace as minutes:seconds')).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('heart-rate thresholds are saved and the history is shown', async ({ page, problems }) => {
    await page.goto('/thresholds');
    await expect(page.getByTestId('threshold-history')).toContainText('FTP');
    await page.getByText('Heart rate', { exact: true }).click();
    await page.locator('#ref-lthr').fill('172');
    await page.locator('#ref-max-hr').fill('190');
    const bar = page.getByTestId('thresholds-save-bar');
    await bar.getByRole('button', { name: 'Save' }).click();
    await expect(bar).toBeHidden();
    const sent = await (await fetch(`${MOCK_API}/__mock/last-settings`)).json();
    expect(sent).toMatchObject({ lthr: 172, maxHr: 190, restingHr: null });
    await expect(page.getByTestId('threshold-history')).toContainText('172 bpm');
    expect(problems.errors).toEqual([]);
  });

  test('form filters the chart by sport', async ({ page, problems }) => {
    await page.goto('/pmc');
    await expect(page.getByTestId('pmc-chart')).toBeVisible();
    const swimming = page.getByRole('radio', { name: 'Swimming' });
    await swimming.click();
    await expect(swimming).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('pmc-chart')).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('custom zone references', () => {
  test.beforeEach(() => resetMockApi());

  test('a custom reference drives its zone system and can be cleared', async ({
    page,
    problems,
  }) => {
    await page.goto('/thresholds');
    const field = page.locator('#ref-custom-z-cp');
    await expect(field).toHaveValue('250');

    // The zones of the custom system are computed from the athlete's own value.
    await page.getByTestId('zone-system-select').selectOption('z-cp');
    const rows = page.getByTestId('zone-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText('228–263 W');

    // Typing updates the ranges live, before saving.
    await field.fill('300');
    await expect(rows.nth(1)).toContainText('273–315 W');

    // Clearing sends null, which removes the stored value.
    await field.fill('');
    await expect(rows.nth(1)).toContainText('—');
    const bar = page.getByTestId('thresholds-save-bar');
    await bar.getByRole('button', { name: 'Save' }).click();
    await expect(bar).toBeHidden();
    const sent = await (await fetch(`${MOCK_API}/__mock/last-settings`)).json();
    expect(sent.customZoneReferenceValues).toEqual({ 'z-cp': null });
    await page.reload();
    await expect(page.locator('#ref-custom-z-cp')).toHaveValue('');
    expect(problems.errors).toEqual([]);
  });

  test('a custom pace reference is typed as min:ss', async ({ page, problems }) => {
    await page.goto('/thresholds');
    await page.getByRole('radio', { name: 'Run' }).click();
    const field = page.locator('#ref-custom-z-trail');
    await field.fill('5:00');
    await field.blur();
    await page.getByTestId('zone-system-select').selectOption('z-trail');
    // Hard = 81–105 % of the reference speed: 6:10–4:46 /km for a 5:00 /km reference.
    await expect(page.getByTestId('zone-row').nth(1)).toContainText('6:10–4:46 /km');
    const bar = page.getByTestId('thresholds-save-bar');
    await bar.getByRole('button', { name: 'Save' }).click();
    await expect(bar).toBeHidden();
    const sent = await (await fetch(`${MOCK_API}/__mock/last-settings`)).json();
    expect(sent.customZoneReferenceValues).toEqual({ 'z-cp': 250, 'z-trail': 300 });
    expect(problems.errors).toEqual([]);
  });
});

test.describe('privacy policy', () => {
  test.beforeEach(() => resetMockApi());

  test('is public, outside the app shell, and switches language', async ({ page, problems }) => {
    await page.context().clearCookies();
    await page.addInitScript(() => localStorage.removeItem('token'));
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Privacy Policy/);
    await expect(page.locator('app-nav')).toHaveCount(0);
    await page.getByRole('button', { name: 'Français' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      /Politique de confidentialité/,
    );
    await expectNoHorizontalOverflow(page);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('import from text', () => {
  test.beforeEach(() => resetMockApi());

  test('imports a batch of workouts into the library', async ({ page, problems }) => {
    await page.goto('/trainings');
    await page.getByTestId('new-workout-more').click();
    await page.getByTestId('import-workouts-btn').click();
    await page
      .getByTestId('notation-text')
      .fill(
        [
          'RUN | Smoke threshold 3x10 | THRESHOLD | 15min W - 3x(10min 95%) r2min - 10min C',
          'BIKE | Smoke endurance | ENDURANCE | 90min Z2',
        ].join('\n'),
      );
    await expect(page.getByTestId('notation-workouts').locator('li')).toHaveCount(2);
    await page.getByTestId('notation-submit').click();

    await expect(page.getByTestId('notation-text')).toBeHidden();
    await expect(page.locator('.history-item', { hasText: 'Smoke threshold 3x10' })).toBeVisible();
    await expect(page.locator('.history-item', { hasText: 'Smoke endurance' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('shows line errors and keeps the import disabled', async ({ page, problems }) => {
    await page.goto('/trainings');
    await page.getByTestId('new-workout-more').click();
    await page.getByTestId('import-workouts-btn').click();
    await page.getByTestId('notation-text').fill('RUN | Broken | ???');
    await expect(page.getByTestId('notation-errors')).toContainText('L1');
    await expect(page.getByTestId('notation-submit')).toBeDisabled();
    expect(problems.errors).toEqual([]);
  });

  test('creates a plan from text and opens it', async ({ page, problems }) => {
    await page.goto('/plans');
    await page.getByTestId('plan-create-btn').click();
    await page.getByTestId('plan-create-text').click();
    await page
      .getByTestId('notation-text')
      .fill(
        [
          'PLAN Smoke FTP block | BIKE',
          '@ss = Smoke sweet spot | SWEET_SPOT | 10min W - 2x(20min 90%) r5min - 10min C',
          'W1 Base',
          '  TUE @ss',
          'W2 = W1',
        ].join('\n'),
      );
    await expect(page.getByTestId('notation-workouts').locator('li')).toHaveCount(1);
    await page.getByTestId('notation-submit').click();

    await expect(page).toHaveURL(/\/plans\/plans-/);
    await page.goto('/trainings');
    await expect(page.locator('.history-item', { hasText: 'Smoke sweet spot' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('generates a plan with AI from the questionnaire, then reviews and creates it', async ({
    page,
    problems,
  }) => {
    await page.goto('/plans');
    await page.getByTestId('plan-create-btn').click();
    await page.getByTestId('plan-create-ai').click();

    const next = page.getByTestId('plan-ai-next');
    // Nothing is preselected: Continue shows what is missing.
    await next.click();
    await expect(page.getByText('Choose a sport.')).toBeVisible();

    await page.getByRole('radio', { name: 'Cycling' }).click();
    await page.getByRole('radio', { name: /Build an aerobic base/ }).click();
    await next.click();
    await next.click(); // schedule defaults are valid
    await page.getByRole('radio', { name: /Intermediate/ }).click();
    await next.click();
    await expectNoHorizontalOverflow(page);
    await next.click(); // review → generate

    await expect(page.getByTestId('notation-intro')).toContainText('Mock plan');
    await expect(page.getByTestId('notation-text')).toHaveValue(/PLAN AI BASE plan/);
    await expect(page.getByTestId('notation-workouts').locator('li')).toHaveCount(1);
    await page.getByTestId('notation-submit').click();
    await expect(page).toHaveURL(/\/plans\/plans-/);
    expect(problems.errors).toEqual([]);
  });

  test('a plan generated for one of my goals is linked to it', async ({ page, problems }) => {
    await page.goto('/plans');
    await page.getByTestId('plan-create-btn').click();
    await page.getByTestId('plan-create-ai').click();
    const next = page.getByTestId('plan-ai-next');

    await page.getByRole('radio', { name: 'Cycling' }).click();
    await page.getByRole('radio', { name: /Prepare a race/ }).click();
    await next.click();
    const goal = page.getByRole('button', { name: /Liège–Bastogne–Liège Challenge/ });
    await goal.click();
    await expect(goal).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#ai-race-name')).toHaveValue('Liège–Bastogne–Liège Challenge');
    await expect(page.getByTestId('plan-ai-goal-hint')).toContainText('linked to this goal');
    await next.click();
    await next.click();
    await page.getByRole('radio', { name: /Intermediate/ }).click();
    await next.click();
    await expect(page.getByText('Linked to your goal')).toBeVisible();

    const generated = page.waitForRequest('**/api/plans/ai/generate');
    await next.click();
    expect((await generated).postDataJSON().goalId).toBe('g-2');
    const created = page.waitForRequest(
      (r) => r.url().endsWith('/api/plans/notation') && r.method() === 'POST',
    );
    await page.getByTestId('notation-submit').click();
    expect((await created).postDataJSON().goalId).toBe('g-2');
    await expect(page).toHaveURL(/\/plans\/plans-/);
    expect(problems.errors).toEqual([]);
  });

  test('manual creation is one of the three choices', async ({ page, problems }) => {
    await page.goto('/plans');
    await page.getByTestId('plan-create-btn').click();
    await page.getByTestId('plan-create-manual').click();
    await expect(page.locator('#plan-title')).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('session comparison', () => {
  test.beforeEach(() => resetMockApi());

  // s22 / s24 are "Sweet spot 3x12" rides of the default fixtures; s53 is another one.
  test('every view renders and the picker adds a session', async ({ page, problems }) => {
    await page.goto('/sessions/compare?ids=s22,s24');
    await expect(page.getByRole('heading', { name: 'Compare activities' })).toBeVisible();
    await expect(page.getByText('Key takeaways')).toBeVisible();

    for (const tab of ['Timeline', 'Intervals', 'Power', 'Overview']) {
      await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
      await expect(page.getByRole('tab', { name: new RegExp(`^${tab}`) })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expectNoHorizontalOverflow(page);
    }

    await page.getByRole('button', { name: /Add an activity/ }).click();
    const picker = page.getByRole('dialog', { name: 'Compare activities' });
    await expect(picker.getByText('Best matches')).toBeVisible();
    await picker.locator('.candidate').first().click();
    await picker.getByRole('button', { name: 'Compare 3 activities' }).click();
    await expect(picker).toBeHidden();
    await expect(page).toHaveURL(/ids=s22,s24,[^&]+/);
    await expect(page.locator('app-comparison-lineup .title')).toHaveCount(3);

    await page
      .getByRole('button', { name: /^Use .* as the reference/ })
      .first()
      .click();
    await expect(page).toHaveURL(/ids=s24,s22/);
    expect(problems.errors).toEqual([]);
  });

  test('a link without sessions explains what to do', async ({ page, problems }) => {
    await page.goto('/sessions/compare');
    await expect(page.getByText('Pick at least two activities')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to history' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });
});

test.describe('empty calendar', () => {
  test('a new account sees how to fill the week', async ({ page, problems }) => {
    await resetMockApi({ empty: true });
    await page.goto('/calendar');
    const hint = page.getByTestId('calendar-empty-hint');
    await expect(hint).toBeVisible();
    await hint.getByRole('link', { name: 'Browse workouts' }).click();
    await expect(page).toHaveURL(/\/trainings$/);
    expect(problems.errors).toEqual([]);
  });

  test('a week with workouts shows no hint', async ({ page, problems }) => {
    await resetMockApi();
    await page.goto('/calendar');
    await expect(page.locator('app-calendar-week-view, app-calendar-month-view')).toBeVisible();
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await expect(page.getByTestId('calendar-empty-hint')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('form page', () => {
  test.beforeEach(() => resetMockApi());

  test('shows volume and links to the explorer', async ({ page, problems }) => {
    await page.goto('/analytics/volume');
    await expect(page).toHaveURL(/\/pmc#volume$/);
    await expect(page.getByTestId('volume-group-by')).toBeVisible();
    await page.getByTestId('explorer-link').click();
    await expect(page).toHaveURL(/\/analytics\/explorer$/);
    expect(problems.errors).toEqual([]);
  });
});
