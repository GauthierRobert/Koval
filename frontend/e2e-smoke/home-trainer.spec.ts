import { expect, expectRideElapsedAtLeast, resetMockApi, test } from './fixtures';
import { virtualBleScript } from './virtual-ble/bundle';

/** What the test reads off the virtual trainer inside the page. */
interface TrainerProbe {
  mode: string;
  ergTarget: number;
  hasControl: boolean;
  connected: boolean;
}

declare global {
  interface Window {
    __virtualBle: {
      trainer: {
        physics: { mode: string; ergTarget: number };
        hasControl: boolean;
        device: { isConnected: boolean; dropLink(): void };
      };
    };
  }
}

/**
 * Home-trainer flow with virtual Bluetooth devices standing in for the hardware: the app's real
 * pairing, FTMS decoding and ERG control run unchanged, from the workout page to the saved ride.
 */
test.describe('home trainer (virtual FTMS trainer over Web Bluetooth)', () => {
  // The loading screen prepares the ride's world: about 10 s on a CPU-only (SwiftShader) runner.
  test.describe.configure({ timeout: 90_000 });
  test.beforeEach(async ({ page }) => {
    await resetMockApi();
    await page.addInitScript({ content: virtualBleScript() });
  });

  const probe = (page: import('@playwright/test').Page) =>
    page.evaluate<TrainerProbe>(() => {
      const t = window.__virtualBle.trainer;
      return {
        mode: t.physics.mode,
        ergTarget: t.physics.ergTarget,
        hasControl: t.hasControl,
        connected: t.device.isConnected,
      };
    });

  test('pairs the trainer, rides with ERG targets, survives a dropout and saves', async ({
    page,
    problems,
  }) => {
    await page.goto('/trainings/t-sweet-spot');
    await page.getByTestId('viz-ride').click();

    // No device yet: the device manager opens on its own.
    const dialog = page.getByRole('dialog', { name: 'Devices' });
    await expect(dialog).toBeVisible();
    const trainerRow = dialog.locator('.device-item', { hasText: 'Smart Trainer' });
    await trainerRow.getByRole('button', { name: 'Pair' }).click();
    await expect(trainerRow).toContainText('Connected · Virtual FTMS Trainer');
    const hrRow = dialog.locator('.device-item', { hasText: 'Heart Rate Monitor' });
    await hrRow.getByRole('button', { name: 'Pair' }).click();
    await expect(hrRow).toContainText('Connected · Virtual HRM');
    await expect(dialog.getByText('ERG mode')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Start workout' }).click();
    // Pedalling sets off by itself once the world is there; the button does it at once.
    await page.waitForFunction(
      () =>
        !document.querySelector('app-ride-loading') ||
        document.querySelector('app-ride-loading .go:not([disabled])'),
      null,
      { timeout: 60_000 },
    );
    const saddleUp = page.getByRole('button', { name: 'Saddle up' });
    if (await saddleUp.isVisible()) await saddleUp.click({ timeout: 2000 }).catch(() => undefined);
    await expect(page.locator('app-ride-loading')).toHaveCount(0, { timeout: 10_000 });
    // Warm-up starts at 45 % of the 265 W FTP: the trainer holds ~119 W and up.
    await expect.poll(async () => (await probe(page)).mode).toBe('erg');
    const first = await probe(page);
    expect(first.ergTarget).toBeGreaterThanOrEqual(115);
    expect(first.ergTarget).toBeLessThan(140);
    // Cycling rides open on the grandma ride; its HUD carries the numbers.
    await expect(page.locator('.power-value')).not.toHaveText(/^\s*0\s*$/);

    // Radio dropout: the app reconnects, takes control again and restores the target.
    await page.evaluate(() => window.__virtualBle.trainer.device.dropLink());
    await expect.poll(async () => (await probe(page)).connected, { timeout: 8000 }).toBe(true);
    await expect
      .poll(async () => {
        const p = await probe(page);
        return p.hasControl && p.mode === 'erg' && p.ergTarget >= 115;
      })
      .toBe(true);

    await expectRideElapsedAtLeast(page, 5);
    await page.getByRole('button', { name: 'End ride' }).click();
    const save = page.waitForRequest(
      (r) => r.method() === 'POST' && /\/api\/sessions$/.test(r.url()),
    );
    await page.getByRole('button', { name: 'Save & sync' }).click();
    const body = (await save).postDataJSON();
    expect(body.totalDurationSeconds).toBeGreaterThanOrEqual(5);
    expect(body.avgPower).toBeGreaterThan(60); // ~120 W, minus the seconds lost to the dropout
    await expect(page.getByText('Saved to your history')).toBeVisible();
    // Strava is linked in the fixtures: the saved ride is uploaded there too.
    await expect(page.getByText('Sent to Strava')).toBeVisible();
    // The load is released once the ride is over.
    await expect.poll(async () => (await probe(page)).mode).toBe('sim');
    expect(problems.errors).toEqual([]);
  });
});
