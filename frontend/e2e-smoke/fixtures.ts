import { expect, test as base, type Page } from '@playwright/test';

const MOCK_API = process.env['MOCK_API_URL'] ?? 'http://localhost:8080';
/**
 * API origin the app under test calls. When it is not the mock (e.g. a dev server already running
 * against a local backend), the test browser sends those requests to the mock instead.
 */
const APP_API = process.env['APP_API_URL'] ?? MOCK_API;
const isApiCall = (url: string) => url.startsWith(MOCK_API) || url.startsWith(APP_API);

/** Reset the mock API to the populated (default), rich (mock-api/rich.mjs) or brand-new account. */
export async function resetMockApi(opts: { empty?: boolean; rich?: boolean } = {}): Promise<void> {
  const query = `empty=${!!opts.empty}&rich=${!!opts.rich}`;
  const res = await fetch(`${MOCK_API}/__mock/reset?${query}`, { method: 'POST' });
  if (!res.ok) throw new Error(`mock reset failed: ${res.status}`);
}

/** Console errors and uncaught exceptions collected while a test runs. */
export interface PageProblems {
  errors: string[];
}

type Fixtures = { problems: PageProblems; pinnedToday: void };

/**
 * Milliseconds to add to the real clock to land on this week's Wednesday. Same rule as
 * `wednesdayShiftMs` in mock-api/clock.mjs, which shifts the mock API: browser and mock agree on
 * "today", and the fixtures the calendar tests use stay inside the visible week (on a Monday,
 * "yesterday" would fall in the previous week).
 */
function wednesdayShiftMs(now = new Date()): number {
  return (3 - now.getDay()) * 86400e3;
}

/**
 * Logged-in page (mock token) that records console errors, page errors and failed API
 * calls; every test fails if any were recorded.
 */
export const test = base.extend<Fixtures>({
  pinnedToday: [
    async ({ page }, use) => {
      const offsetMs = wednesdayShiftMs();
      if (offsetMs) {
        await page.addInitScript((offset: number) => {
          const RealDate = Date;
          class ShiftedDate extends RealDate {
            constructor(...args: ConstructorParameters<DateConstructor> | []) {
              if (args.length === 0) super(RealDate.now() + offset);
              else super(...(args as ConstructorParameters<DateConstructor>));
            }
            static override now(): number {
              return RealDate.now() + offset;
            }
          }
          globalThis.Date = ShiftedDate as DateConstructor;
        }, offsetMs);
      }
      await use();
    },
    { auto: true },
  ],
  problems: async ({ page }, use) => {
    const problems: PageProblems = { errors: [] };
    page.on('pageerror', (e) => problems.errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) {
        problems.errors.push(`console: ${m.text()}`);
      }
    });
    page.on('response', (r) => {
      if (isApiCall(r.url()) && r.status() >= 400) {
        problems.errors.push(`http ${r.status()} ${r.request().method()} ${r.url()}`);
      }
    });
    if (APP_API !== MOCK_API) {
      await page.route(`${APP_API}/**`, (route) =>
        route.continue({ url: route.request().url().replace(APP_API, MOCK_API) }),
      );
    }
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

/**
 * Waits until the live ride clock (`.total-progress`, "Total Elapsed: m:ss") reaches at least
 * `seconds`. The clock keeps ticking, so waiting for one exact value misses it on a slow runner.
 */
export async function expectRideElapsedAtLeast(
  page: Page,
  seconds: number,
  timeout = 10_000,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const text = (await page.locator('.total-progress').textContent()) ?? '';
        const parts =
          text
            .match(/(\d+(?::\d{2})+)/)?.[1]
            .split(':')
            .map(Number) ?? [];
        return parts.reduce((total, part) => total * 60 + part, 0);
      },
      { timeout },
    )
    .toBeGreaterThanOrEqual(seconds);
}
