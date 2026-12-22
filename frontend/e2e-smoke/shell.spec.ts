import { expect, resetMockApi, test } from './fixtures';

test.describe('app shell', () => {
  test.beforeEach(() => resetMockApi());

  test('a notification opens the page it is about', async ({ page, problems, isMobile }) => {
    await page.goto('/dashboard');
    const bell = page.getByRole('button', { name: 'Notifications, 1 unread', exact: true });
    await (isMobile ? bell.last() : bell.first()).click();
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    await panel.getByRole('button', { name: /^New workout assigned/ }).click();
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
