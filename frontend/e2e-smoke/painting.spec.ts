import { expect, resetMockApi, startRide, test } from './fixtures';
import { WEBGPU_SHOWN } from './chromium-args';

/**
 * The ride's painted world, really drawn. Without a graphics card that takes a second or more a
 * frame, so these rides are few, on a small window, at the lowest quality.
 */
test.use({
  launchOptions: {
    executablePath: process.env['PW_CHROMIUM_PATH'] || undefined,
    args: WEBGPU_SHOWN,
  },
});

test.describe('live session: the painted world', () => {
  test.describe.configure({ timeout: 150_000 });
  test.beforeEach(async ({ page, isMobile }) => {
    await resetMockApi();
    if (!isMobile) await page.setViewportSize({ width: 800, height: 560 });
    await page.addInitScript(() =>
      localStorage.setItem('koval.grandmaGame.prefs', JSON.stringify({ quality: 'low' })),
    );
  });

  test('rides in another season and relights the world at dusk', async ({ page, problems }) => {
    // ?season=autumn shows the autumn colours whatever the date.
    await page.goto('/active-session?demo=1&perf=1&season=autumn');
    await startRide(page);
    await expect(page.locator('.perf-readout')).toContainText(/\d+ fps/, { timeout: 60_000 });
    const shots = process.env['GAME_SHOTS'];
    if (shots) await page.screenshot({ path: `${shots}/ride-autumn.png` });
    await page.getByRole('button', { name: 'Game settings' }).first().click();
    await page.getByLabel('Time of day').selectOption('dusk');
    await page.keyboard.press('Escape');
    // Still drawing after the change of light (everything is baked again for it).
    await page.waitForTimeout(1500);
    await expect(page.locator('.perf-readout')).toContainText(/\d+ fps/, { timeout: 60_000 });
    if (shots) await page.screenshot({ path: `${shots}/ride-autumn-dusk.png` });
    expect(problems.errors).toEqual([]);
  });

  test('shows the frame-time readout with ?perf=1', async ({ page, problems }) => {
    // The painting, whatever the machine: a computer with a graphics card would draw in 3D.
    await page.goto('/active-session?demo=1&perf=1&picture=painting');
    await startRide(page);
    // One report a second: frames a second, the tier, the canvas and where it is drawn.
    await expect(page.locator('.perf-readout')).toContainText(/\d+ fps/, { timeout: 60_000 });
    await expect(page.locator('.perf-readout')).toContainText(/low|medium|high|ultra/);
    await expect(page.locator('.perf-readout')).toContainText(/webgpu/);
    expect(problems.errors).toEqual([]);
  });
});
