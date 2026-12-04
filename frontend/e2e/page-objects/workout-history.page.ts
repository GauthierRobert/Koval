import { type Page, type Locator } from '@playwright/test';

export class WorkoutHistoryPage {
  readonly page: Page;
  readonly stravaSyncBtn: Locator;
  readonly fitUploadInput: Locator;
  readonly dateFromInput: Locator;
  readonly dateToInput: Locator;
  readonly sessionAnalysis: Locator;

  constructor(page: Page) {
    this.page = page;
    this.stravaSyncBtn = page.locator('[data-testid="strava-sync-btn"]');
    this.fitUploadInput = page.locator('[data-testid="fit-upload-input"]');
    this.dateFromInput = page.locator('[data-testid="date-from"]');
    this.dateToInput = page.locator('[data-testid="date-to"]');
    this.sessionAnalysis = page.locator('app-session-analysis');
  }

  async goto() {
    // The list opens as an icon rail by default; these tests drive its full toolbar.
    await this.page.addInitScript(() => localStorage.setItem('koval.history.listCollapsed', '0'));
    await this.page.goto('/history');
    await this.page.waitForLoadState('networkidle');
  }

  getSessionItems(): Locator {
    return this.page.locator('[data-testid="session-item"]');
  }

  getSessionItem(title: string): Locator {
    return this.page.locator('[data-testid="session-item"]').filter({ hasText: title });
  }

  async selectSession(title: string) {
    await this.getSessionItem(title).click();
  }

  getSportFilterPills(): Locator {
    return this.page.locator('[data-testid="sport-filter"]');
  }

  /** Sport pill by its label (All, Bike, Run, Swim). */
  async filterBySport(label: string) {
    await this.getSportFilterPills().filter({ hasText: label }).click();
  }

  /** The date range lives in the Filters dialog; opens it when needed. */
  async openFilters() {
    if (!(await this.dateFromInput.isVisible())) {
      await this.page.locator('[data-testid="history-filters-btn"]').click();
    }
  }

  async setDateFrom(date: string) {
    await this.openFilters();
    await this.dateFromInput.fill(date);
    await this.dateFromInput.dispatchEvent('change');
  }

  async setDateTo(date: string) {
    await this.openFilters();
    await this.dateToInput.fill(date);
    await this.dateToInput.dispatchEvent('change');
  }

  async uploadFitFile(filePath: string) {
    await this.fitUploadInput.setInputFiles(filePath);
  }
}
