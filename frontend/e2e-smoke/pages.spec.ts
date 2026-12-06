import { expect, expectNoHorizontalOverflow, resetMockApi, test } from './fixtures';

/**
 * Every top-level destination renders inside the app shell with no console/API errors and
 * no horizontal scroll, for both a populated and a brand-new account. Disabled features
 * (live session, in-app AI chat) are intentionally not covered.
 */
const ROUTES = [
  '/dashboard',
  '/calendar',
  '/trainings',
  '/trainings/new',
  '/plans',
  '/history',
  '/goals',
  '/races',
  '/pacing',
  '/pmc',
  '/analytics/power',
  '/analytics/explorer',
  '/analytics/running',
  '/analytics/volume',
  '/thresholds',
  '/clubs',
  '/coach',
  '/groups',
  '/zones',
  '/coach-context',
  '/context',
  '/oauth-clients',
];

for (const empty of [false, true]) {
  test.describe(empty ? 'new account' : 'populated account', () => {
    test.beforeEach(() => resetMockApi({ empty }));

    for (const route of ROUTES) {
      test(`renders ${route}`, async ({ page, problems }) => {
        await page.goto(route);
        // On desktop, /history opens its first session in the detail pane (/history/:id).
        const detailSuffix = route === '/history' ? '(\\/[^/]+)?' : '';
        await expect(page).toHaveURL(new RegExp(`${route.replace(/\//g, '\\/')}${detailSuffix}$`));
        await expect(page.locator('#main-content')).toBeVisible();
        await expect(page.locator('app-nav'), 'app shell (navigation)').toHaveCount(1);
        await expect(page.locator('.page-content')).not.toBeEmpty();
        // Let lazy data settle before checking layout.
        await page.waitForLoadState('networkidle').catch(() => undefined);
        await expectNoHorizontalOverflow(page);
        expect(problems.errors).toEqual([]);
      });
    }
  });
}

test.describe('club detail tabs', () => {
  test.beforeEach(() => resetMockApi());

  for (const tab of ['feed', 'sessions', 'members']) {
    test(`renders the ${tab} tab`, async ({ page, problems }) => {
      await page.goto(`/clubs/c-1/${tab}`);
      await expect(page.getByRole('tab', { selected: true })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      expect(problems.errors).toEqual([]);
    });
  }
});

test.describe('logged out', () => {
  test('the login page has no app navigation', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto('/login');
    await expect(page.getByRole('button', { name: /Google/ })).toBeVisible();
    await expect(page.locator('app-nav')).toHaveCount(0);
    await context.close();
  });
});
