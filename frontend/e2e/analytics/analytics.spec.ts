import { test, expect } from '../fixtures/base.fixture';
import { AnalyticsPage } from '../page-objects/analytics.page';
import { createSession, deleteSession } from '../fixtures/test-data.fixture';
import { injectAuth } from '../fixtures/auth.fixture';

test.describe('Analytics', () => {
  let analyticsPage: AnalyticsPage;
  const createdSessionIds: string[] = [];

  test.afterEach(async ({ apiContext, athlete }) => {
    for (const id of createdSessionIds) {
      await deleteSession(apiContext, athlete.token, id).catch(() => {});
    }
    createdSessionIds.length = 0;
  });

  test('power page lists records and finds a duration on the curve', async ({
    page,
    athlete,
    apiContext,
  }) => {
    const session = await createSession(apiContext, athlete.token, {
      title: 'Power Curve Session',
      sportType: 'CYCLING',
      totalDurationSeconds: 3600,
      avgPower: 250,
      tss: 100,
    });
    createdSessionIds.push(session.id);

    await apiContext.put(`http://localhost:8080/api/sessions/${session.id}/power-curve`, {
      headers: { Authorization: `Bearer ${athlete.token}` },
      data: { '5': 450, '15': 400, '30': 370, '60': 340, '300': 280, '1200': 250, '3600': 230 },
    });

    await injectAuth(page, athlete);
    analyticsPage = new AnalyticsPage(page);
    await analyticsPage.goto();

    await expect(analyticsPage.headline).toBeVisible({ timeout: 10_000 });
    await expect(analyticsPage.getRecordCards().first()).toBeVisible();
    await analyticsPage.selectDuration('5min');
    await expect(analyticsPage.curveTooltip).toContainText('5min');
  });

  test('switching the period keeps the records table', async ({ page, athlete, apiContext }) => {
    const session = await createSession(apiContext, athlete.token, {
      title: 'Period Session',
      sportType: 'CYCLING',
      totalDurationSeconds: 3600,
      avgPower: 280,
    });
    createdSessionIds.push(session.id);
    await apiContext.put(`http://localhost:8080/api/sessions/${session.id}/power-curve`, {
      headers: { Authorization: `Bearer ${athlete.token}` },
      data: { '5': 500, '15': 420, '60': 350, '300': 300, '1200': 270, '3600': 250 },
    });

    await injectAuth(page, athlete);
    analyticsPage = new AnalyticsPage(page);
    await analyticsPage.goto();

    await analyticsPage.selectPeriod('1 year');
    await expect(analyticsPage.period('1 year')).toHaveAttribute('aria-checked', 'true');
    await expect(analyticsPage.getRecordCards().first()).toBeVisible();
  });

  test('volume tab renders chart and table', async ({ page, athlete, apiContext }) => {
    const session = await createSession(apiContext, athlete.token, {
      title: 'Volume Session',
      sportType: 'CYCLING',
      totalDurationSeconds: 3600,
      avgPower: 200,
      tss: 80,
    });
    createdSessionIds.push(session.id);

    await injectAuth(page, athlete);
    analyticsPage = new AnalyticsPage(page);
    await analyticsPage.gotoVolume();

    // Volume tab content should show
    const volumeChart = analyticsPage.getVolumeChart();
    const emptyState = analyticsPage.getEmptyState();

    const hasChart = await volumeChart.isVisible().catch(() => false);
    const isEmpty = await emptyState.isVisible().catch(() => false);
    expect(hasChart || isEmpty).toBeTruthy();

    // If the chart is visible, its numbers are one fold away
    if (hasChart) {
      await analyticsPage.openVolumeTable();
      await expect(analyticsPage.getVolumeTableRows().first()).toBeVisible();
    }
  });
  test('volume group-by toggle switches between week and month', async ({
    page,
    athlete,
    apiContext,
  }) => {
    const session = await createSession(apiContext, athlete.token, {
      title: 'GroupBy Session',
      sportType: 'CYCLING',
      totalDurationSeconds: 3600,
      avgPower: 200,
      tss: 90,
    });
    createdSessionIds.push(session.id);

    await injectAuth(page, athlete);
    analyticsPage = new AnalyticsPage(page);
    await analyticsPage.gotoVolume();

    // Switch to month view
    await analyticsPage.setVolumeGroupBy('month');
    await page.waitForTimeout(500);

    // Switch back to week view
    await analyticsPage.setVolumeGroupBy('week');
    await page.waitForTimeout(500);

    // Page should still be functional (no errors)
    await expect(analyticsPage.volumeUnit('week')).toHaveAttribute('aria-checked', 'true');
  });
});
