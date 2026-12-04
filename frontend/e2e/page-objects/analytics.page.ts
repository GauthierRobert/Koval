import { type Page, type Locator } from '@playwright/test';

/** The Power page (curve + records) and the Volume page. */
export class AnalyticsPage {
  readonly page: Page;
  readonly headline: Locator;
  readonly curveTooltip: Locator;
  readonly ftpSuggestion: Locator;
  readonly volumeGroupBy: Locator;

  constructor(page: Page) {
    this.page = page;
    this.headline = page.getByTestId('power-headline');
    this.curveTooltip = page.getByTestId('power-curve-tooltip');
    this.ftpSuggestion = page.getByTestId('ftp-suggestion');
    this.volumeGroupBy = page.getByTestId('volume-group-by');
  }

  async goto() {
    await this.page.goto('/analytics/power');
    await this.page.waitForLoadState('networkidle');
  }

  async gotoVolume() {
    await this.page.goto('/analytics/volume');
    await this.page.waitForLoadState('networkidle');
  }

  async selectPeriod(label: 'Last 42 days' | 'Last 90 days' | 'This year') {
    await this.page.getByRole('button', { name: label }).click();
  }

  getRecordCards(): Locator {
    return this.page.getByTestId('record-card');
  }

  async selectDuration(label: string) {
    await this.getRecordCards().filter({ hasText: label }).getByRole('button').click();
  }

  getVolumeChart(): Locator {
    return this.page.locator('app-volume-chart');
  }

  async setVolumeGroupBy(value: 'week' | 'month') {
    await this.volumeGroupBy.selectOption(value);
  }

  getVolumeTableRows(): Locator {
    return this.page.locator('.volume-table tbody tr');
  }

  getEmptyState(): Locator {
    return this.page.locator('.empty-state');
  }
}
