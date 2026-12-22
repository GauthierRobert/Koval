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
    await this.page.goto('/pmc#volume');
    await this.page.waitForLoadState('networkidle');
  }

  async selectPeriod(label: '6 weeks' | '3 months' | '6 months' | '1 year') {
    await this.period(label).click();
  }

  /** The first picker of the page: "Power over time" below has its own. */
  period(label: string): Locator {
    return this.page.locator('.page-header').getByRole('radio', { name: label });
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
    await this.volumeUnit(value).click();
  }

  volumeUnit(value: 'week' | 'month'): Locator {
    return this.volumeGroupBy.getByRole('radio', { name: value === 'week' ? 'Weeks' : 'Months' });
  }

  /** The table is folded under the chart. */
  async openVolumeTable() {
    await this.page.locator('.volume-table > summary').click();
  }

  getVolumeTableRows(): Locator {
    return this.page.locator('.volume-table tbody tr');
  }

  getEmptyState(): Locator {
    return this.page.locator('app-empty-state').first();
  }
}
