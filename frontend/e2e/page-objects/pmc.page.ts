import { type Page, type Locator } from '@playwright/test';

export class PmcPage {
  readonly page: Page;
  readonly ctlBadge: Locator;
  readonly atlBadge: Locator;
  readonly tsbBadge: Locator;
  readonly pmcChart: Locator;
  readonly formZone: Locator;
  readonly outlook: Locator;

  constructor(page: Page) {
    this.page = page;
    this.ctlBadge = page.locator('[data-testid="pmc-ctl-badge"]');
    this.atlBadge = page.locator('[data-testid="pmc-atl-badge"]');
    this.tsbBadge = page.locator('[data-testid="pmc-tsb-badge"]');
    this.pmcChart = page.locator('[data-testid="pmc-chart"]');
    this.formZone = page.getByTestId('form-zone');
    this.outlook = page.getByTestId('form-outlook');
  }

  async goto() {
    await this.page.goto('/pmc');
    await this.page.waitForLoadState('networkidle');
  }

  async selectRange(label: '6 weeks' | '3 months' | '6 months' | '1 year') {
    await this.range(label).click();
  }

  /** The training volume section below has the same choices, so look in the chart panel only. */
  range(label: string): Locator {
    return this.pmcChart.getByRole('radio', { name: label });
  }

  getCtlValue(): Locator {
    return this.ctlBadge.locator('.value');
  }

  getAtlValue(): Locator {
    return this.atlBadge.locator('.value');
  }

  getTsbValue(): Locator {
    return this.tsbBadge.locator('.value');
  }
}
