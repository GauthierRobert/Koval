import { expect, resetMockApi, test } from './fixtures';

test.describe('metric explorer', () => {
  test.beforeEach(() => resetMockApi());

  test('a dot is read under the chart and opens its session', async ({ page, problems }) => {
    await page.goto('/analytics/explorer');
    await expect(page.getByTestId('explorer-headline')).toContainText('Training load');
    const plot = page.locator('app-explorer-chart .plot');
    await plot.click();
    const readout = page.getByTestId('explorer-readout');
    await expect(readout).toContainText('TSS');
    await readout.getByRole('link', { name: 'Open activity' }).click();
    await expect(page).toHaveURL(/\/history\/.+/);
    expect(problems.errors).toEqual([]);
  });
});

test.describe('zone systems', () => {
  test.beforeEach(() => resetMockApi());

  test('edits a system and refuses zones that go back down', async ({
    page,
    problems,
    isMobile,
  }) => {
    await page.goto('/zones');
    const systems = page.getByTestId('zone-system');
    await expect(systems.first()).toBeVisible();
    // A phone shows the list first; a wide screen opens the default system.
    if (isMobile) await systems.first().click();
    const second = page.getByTestId('zone-edit-row').nth(1);
    const from = second.getByLabel('From (%)');
    await from.fill('0');
    const bar = page.getByTestId('zones-save-bar');
    await expect(second).toContainText('must start higher');
    // Save goes to what is wrong instead of saving it.
    await bar.getByRole('button', { name: 'Save' }).click();
    await expect(from).toBeFocused();
    await expect(bar).toContainText('Correct what is marked');
    await from.fill('58');
    await bar.getByRole('button', { name: 'Save' }).click();
    await expect(bar).toBeHidden();
    await expect(from).toHaveValue('58');
    expect(problems.errors).toEqual([]);
  });
});
