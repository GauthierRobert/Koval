import { expect, test as base, type Page } from '@playwright/test';

const MOCK_API = 'http://localhost:8080';

/** Reset the mock API to the populated (default) or brand-new account. */
export async function resetMockApi(opts: { empty?: boolean } = {}): Promise<void> {
  const res = await fetch(`${MOCK_API}/__mock/reset?empty=${!!opts.empty}`, { method: 'POST' });
  if (!res.ok) throw new Error(`mock reset failed: ${res.status}`);
}

/** Console errors and uncaught exceptions collected while a test runs. */
export interface PageProblems {
  errors: string[];
}

type Fixtures = { problems: PageProblems };

/**
 * Logged-in page (mock token) that records console errors, page errors and failed API
 * calls; every test fails if any were recorded.
 */
export const test = base.extend<Fixtures>({
  problems: async ({ page }, use) => {
    const problems: PageProblems = { errors: [] };
    page.on('pageerror', (e) => problems.errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) {
        problems.errors.push(`console: ${m.text()}`);
      }
    });
    page.on('response', (r) => {
      if (r.url().startsWith(MOCK_API) && r.status() >= 400) {
        problems.errors.push(`http ${r.status()} ${r.request().method()} ${r.url()}`);
      }
    });
    await page.addInitScript(() => {
      localStorage.setItem('token', 'mock-token');
    });
    await use(problems);
    expect(problems.errors, 'console / page / API errors').toEqual([]);
  },
});

export { expect };

/** Fails when the document is wider than the viewport (horizontal scroll). */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'horizontal overflow in px').toBeLessThanOrEqual(1);
}
