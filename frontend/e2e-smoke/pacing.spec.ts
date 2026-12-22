import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, expectNoHorizontalOverflow, resetMockApi, test } from './fixtures';

/** Real course used by the backend pacing tests; the mock answers with the plan the engine made from it. */
const NICE_GPX = path.join(__dirname, '../../backend/src/test/resources/gpx/IM 70.3 Nice_Bike.gpx');

test.describe('pacing plan', () => {
  test.beforeEach(() => resetMockApi());

  test('generates a bike plan and explores it by terrain section', async ({
    page,
    problems,
    isMobile,
  }) => {
    await page.goto('/pacing');
    const bike = page.locator('.disc-pill', { hasText: 'Bike' });
    await expect(async () => {
      await bike.click();
      await expect(bike).toHaveClass(/active/, { timeout: 1000 });
    }).toPass();
    await expect(page.locator('app-gpx-upload-zone')).toHaveCount(1);
    await page.locator('app-gpx-upload-zone input[type="file"]').setInputFiles(NICE_GPX);
    await page.getByRole('button', { name: 'Generate pacing plan' }).click();

    // Header and inputs in words
    await expect(page.getByTestId('pacing-results-title')).toHaveText('IM 70.3 Nice Bike');
    await expect(page.locator('app-pacing-results-header .meta')).toContainText(
      '91.6 km · +1,458 m climbing',
    );
    const inputs = page.getByTestId('pacing-inputs');
    await expect(inputs).toContainText('FTP 265 W · 70 kg');
    await expect(inputs).toContainText('Target 212 W NP (auto, 80% FTP)');

    // Key numbers
    const kpis = page.getByTestId('pacing-kpi');
    await expect(kpis.first()).toContainText('Bike split');
    await expect(kpis.first()).toContainText('2:53:50');
    await expect(kpis.nth(1)).toContainText('Normalized power');
    await expect(kpis.nth(1)).toContainText('211 W');

    // Race plan: a handful of terrain sections instead of hundreds of power bands
    const rows = page.getByTestId('plan-row');
    const normal = await rows.count();
    expect(normal).toBeGreaterThanOrEqual(5);
    expect(normal).toBeLessThanOrEqual(25);
    await expect(
      page.getByText(`${normal} sections, split where the terrain changes`),
    ).toBeVisible();
    await expect(rows.first()).toContainText('Rolling');
    await expect(page.getByRole('cell', { name: /Climb/ }).first()).toBeVisible();

    await page.getByRole('button', { name: 'Fine' }).click();
    await expect.poll(() => rows.count()).toBeGreaterThan(normal);
    await page.getByRole('button', { name: 'Coarse' }).click();
    await expect.poll(() => rows.count()).toBeLessThan(normal);

    // The last row ends on the bike split
    await expect(rows.last()).toContainText('2:53:50');

    // Power / speed switch changes the plan's main column
    await expect(page.getByRole('columnheader', { name: 'Hold' })).toBeVisible();
    await page.getByRole('button', { name: 'Speed', exact: true }).click();
    await expect(page.getByRole('columnheader', { name: 'Hold' })).toHaveCount(0);
    await expect(rows.first()).toContainText('km/h');
    await page.getByRole('button', { name: 'Power', exact: true }).click();

    // Hovering a plan row highlights it; hovering the profile shows a readout
    if (!isMobile) {
      await rows.nth(1).hover();
      await expect(rows.nth(1)).toHaveClass(/highlighted/);
      const plot = page.getByTestId('course-profile-plot');
      const box = (await plot.boundingBox())!;
      await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
      await expect(plot.getByRole('status')).toContainText('km');
      await expect(plot.getByRole('status')).toContainText('W');
    }

    // On phones the map comes after the plan and loads once scrolled to
    await page.locator('.map-box').scrollIntoViewIfNeeded();
    await expect(page.locator('app-route-map .leaflet-container')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Back to the form
    if (isMobile) {
      await page.getByTestId('pacing-more').click();
      await page.getByRole('menuitem', { name: 'New pacing plan' }).click();
    } else {
      await page.getByRole('button', { name: 'New pacing plan' }).click();
    }
    await expect(page.getByRole('button', { name: 'Generate pacing plan' })).toBeVisible();
    expect(problems.errors).toEqual([]);
  });

  test('accepts a GPX picked on a phone without extension or GPX type', async ({
    page,
    problems,
    isMobile,
  }) => {
    await page.goto('/pacing');
    const bikeZone = page.getByTestId('gpx-zone-bike');
    const bikeInput = bikeZone.locator('input[type="file"]');
    // Phone pickers grey out files when `accept` names an extension they do not know.
    if (isMobile) await expect(bikeInput).not.toHaveAttribute('accept');

    const generate = page.getByRole('button', { name: 'Generate pacing plan' });
    await expect(generate).toBeDisabled();
    await expect(
      page.getByText('Upload the Bike GPX + Run GPX to generate a pacing plan'),
    ).toBeVisible();

    // Shared from Drive / Messages: no extension, generic MIME type.
    await bikeInput.setInputFiles({
      name: 'Download',
      mimeType: 'application/octet-stream',
      buffer: readFileSync(NICE_GPX),
    });
    await expect(bikeZone).toContainText('91.6 km · +1,458 m');
    await expect(page.getByText('Upload the Run GPX to generate a pacing plan')).toBeVisible();

    // A file that is not a GPX is refused right away, whatever its name.
    const runZone = page.getByTestId('gpx-zone-run');
    await runZone.locator('input[type="file"]').setInputFiles({
      name: 'run.gpx',
      mimeType: 'text/plain',
      buffer: Buffer.from('not a course'),
    });
    await expect(runZone.getByRole('alert')).toContainText('not a GPX course');
    await expect(generate).toBeDisabled();

    await runZone.locator('input[type="file"]').setInputFiles({
      name: 'run',
      mimeType: 'text/plain',
      buffer: readFileSync(NICE_GPX),
    });
    await expect(runZone.getByRole('alert')).toHaveCount(0);
    await expect(generate).toBeEnabled();
    await expectNoHorizontalOverflow(page);
    expect(problems.errors).toEqual([]);
  });
});
