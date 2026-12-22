import { expect, test as base, type Page, type Route } from '@playwright/test';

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

/** Marks an answer made up by `failApi`, so the `problems` fixture does not count it. */
const SIMULATED_FAILURE_HEADER = 'x-simulated-failure';
const failingRoutes = new WeakMap<Page, (route: Route) => Promise<void>>();

/**
 * From now on the API answers `status` (503: server unreachable) to every call whose URL contains
 * one of `patterns` ('all' = every call but the sign-in check). Call it again to change the list.
 *
 *   await failApi(page, '/api/goals', '/api/races');
 *   … the page says what could not be loaded …
 *   await restoreApi(page);
 *   await page.getByTestId('load-error-retry').click();
 */
export async function failApi(page: Page, ...patterns: string[]): Promise<void> {
  await failApiWith(page, 503, ...patterns);
}

/** `failApi` with another status, e.g. 404 for a wrong code or 409 for a conflict. */
export async function failApiWith(
  page: Page,
  status: number,
  ...patterns: string[]
): Promise<void> {
  await restoreApi(page);
  const handler = async (route: Route): Promise<void> => {
    const url = route.request().url();
    const fails =
      isApiCall(url) &&
      route.request().method() !== 'OPTIONS' &&
      patterns.some((pattern) =>
        pattern === 'all' ? !url.includes('/api/auth/me') : url.includes(pattern),
      );
    if (!fails) return route.fallback();
    return route.fulfill({
      status,
      contentType: 'application/json',
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': SIMULATED_FAILURE_HEADER,
        [SIMULATED_FAILURE_HEADER]: '1',
      },
      body: '{}',
    });
  };
  failingRoutes.set(page, handler);
  await page.route('**/api/**', handler);
}

/** Ends `failApi`: the mock API answers again. */
export async function restoreApi(page: Page): Promise<void> {
  const handler = failingRoutes.get(page);
  if (!handler) return;
  failingRoutes.delete(page);
  await page.unroute('**/api/**', handler);
}

type Fixtures = { problems: PageProblems; pinnedToday: void; signedIn: boolean };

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
  /** `test.use({ signedIn: false })` starts without a token, for sign-in and log-out journeys. */
  signedIn: [true, { option: true }],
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
  problems: async ({ page, signedIn }, use) => {
    const problems: PageProblems = { errors: [] };
    page.on('pageerror', (e) => problems.errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) {
        problems.errors.push(`console: ${m.text()}`);
      }
    });
    page.on('response', (r) => {
      // `failApi` answers are the point of the test, not a problem.
      const expected = r.headers()[SIMULATED_FAILURE_HEADER];
      if (isApiCall(r.url()) && r.status() >= 400 && !expected) {
        problems.errors.push(`http ${r.status()} ${r.request().method()} ${r.url()}`);
      }
    });
    if (APP_API !== MOCK_API) {
      await page.route(`${APP_API}/**`, (route) =>
        route.continue({ url: route.request().url().replace(APP_API, MOCK_API) }),
      );
    }
    if (signedIn) {
      await page.addInitScript(() => {
        localStorage.setItem('token', 'mock-token');
      });
    }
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
 * Waits until the ride clock in the game's HUD (`.stat.time`, "m:ss") reaches at least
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
        const text = (await page.locator('.stat.time b').textContent()) ?? '';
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

/** Start, then the loading screen until the (simulated) rider's pedalling sets off. */
export async function startRide(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.getByRole('heading', { name: /^On the way to/ })).toBeVisible();
  await expect(page.locator('app-ride-loading')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('app-grandma-game')).toBeVisible();
}
