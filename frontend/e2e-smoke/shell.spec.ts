import { expect, resetMockApi, test } from './fixtures';

test.describe('app shell', () => {
  test.beforeEach(() => resetMockApi());

  test('a notification opens the page it is about', async ({ page, problems, isMobile }) => {
    await page.goto('/dashboard');
    const bell = page.getByRole('button', { name: 'Notifications, 1 unread', exact: true });
    await (isMobile ? bell.last() : bell.first()).click();
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    await panel.getByRole('button', { name: /^New workout .*Sweet spot 3x12/ }).click();
    await expect(page).toHaveURL(/\/calendar/);
    await expect(panel).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('leaving the training context with unsaved text asks first', async ({ page, problems }) => {
    await page.goto('/context');
    const section = page.locator('textarea').first();
    await section.fill('Two hard sessions a week at most.');
    const calendar = page
      .getByRole('link', { name: 'Calendar', exact: true })
      .filter({ visible: true });
    await calendar.first().click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/\/context$/);
    await expect(section).toHaveValue('Two hard sessions a week at most.');
    await calendar.first().click();
    await dialog.getByRole('button', { name: 'Leave' }).click();
    await expect(page).toHaveURL(/\/calendar/);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('back button', () => {
  test('closes the "More" drawer, and a page opened from it is one step', async ({
    page,
    isMobile,
    problems,
  }) => {
    test.skip(!isMobile, 'the drawer is for phones');
    await page.goto('/dashboard');
    const more = page.getByRole('button', { name: 'More', exact: true });
    const drawer = page.locator('.sidenav.is-open');
    await more.click();
    await expect(drawer).toBeVisible();
    await page.goBack();
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL(/\/dashboard$/);

    await more.click();
    await drawer.getByRole('link', { name: 'Goals' }).click();
    await expect(page).toHaveURL(/\/goals$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(drawer).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('settings are two taps away on a phone', async ({ page, isMobile, problems }) => {
    test.skip(!isMobile, 'the button is for phones');
    await page.goto('/dashboard');
    await page.getByRole('button', { name: 'More', exact: true }).click();
    const drawer = page.locator('.sidenav.is-open');
    await drawer.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    await expect(drawer).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });
});
