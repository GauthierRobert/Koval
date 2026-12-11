import { Locator, Page } from '@playwright/test';
import { expect, expectNoHorizontalOverflow, resetMockApi, test } from './fixtures';

/** Where the review screenshots go (outside the repo unless overridden). */
const SHOTS = process.env['BUILDER_SHOTS_DIR'] ?? 'test-results/builder-shots';

const shape = (page: Page, key: string) => page.getByTestId(`builder-shape-${key}`);
const rows = (page: Page) => page.getByTestId('builder-item');

/**
 * Pointer drag with intermediate moves, so the CDK sees a real drag (not a click). `below` keeps
 * moving down through the target once the dragged item has entered the list, as a user would.
 */
async function dragTo(
  page: Page,
  from: Locator,
  to: Locator,
  where: 'onto' | 'below' | 'left' = 'onto',
) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 6, a.y + a.height / 2 + 6, { steps: 4 });
  const x = where === 'left' ? b.x + 6 : b.x + b.width / 2;
  await page.mouse.move(x, where === 'left' ? b.y + b.height / 2 : b.y + 8, { steps: 12 });
  if (where === 'below') {
    const moved = (await to.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, moved.y + moved.height - 4, { steps: 10 });
  }
  await page.mouse.up();
}

test.describe('workout builder', () => {
  test.describe.configure({ timeout: 90_000 });
  // Playwright requires an object pattern here, even an empty one.
  // eslint-disable-next-line no-empty-pattern
  test.beforeEach(({}, info) => {
    const phoneOnly = info.title.includes('narrow phone');
    const desktopOnly = info.title.includes('reorders blocks');
    test.skip(phoneOnly && info.project.name !== 'mobile', 'Phone dock only.');
    test.skip(
      desktopOnly && info.project.name === 'mobile',
      'Mouse drag runs on desktop; phones place by tap.',
    );
  });

  // Asks for `problems` so the mock sign-in is in place before the first navigation.
  test.beforeEach(async ({ page, problems }) => {
    void problems;
    await resetMockApi();
    // Review in the Brussels Triathlon Club colours (orange primary, blue secondary).
    await page.addInitScript(() => localStorage.setItem('theme-pack', 'btc'));
    await page.goto('/trainings/new');
  });

  test('builds from the shape deck and edits blocks in place', async ({ page, problems }, info) => {
    const p = info.project.name;
    await expect(shape(page, 'RAMP_UP')).toBeVisible();
    await expect(page.getByTestId('builder-template-SWEET_SPOT')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/${p}-1-empty.png`, fullPage: true });

    // Tap a shape: it is held, the slots appear; Cancel puts it back.
    await shape(page, 'STEADY').click();
    await expect(shape(page, 'STEADY')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('builder-slot')).toHaveCount(1);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByTestId('builder-slot')).toHaveCount(0);

    // Ramp up, then intervals after it, then a ramp down before the intervals.
    await shape(page, 'RAMP_UP').click();
    await page.getByTestId('builder-slot').first().click();
    await shape(page, 'INTERVALS').click();
    await expect(page.getByTestId('builder-slot')).toHaveCount(2);
    await page.screenshot({ path: `${SHOTS}/${p}-2-placing.png`, fullPage: true });
    await page.getByTestId('builder-slot').last().click();
    await shape(page, 'RAMP_DOWN').click();
    await page.getByTestId('builder-slot').last().click();
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).nth(0)).toContainText('Ramp up');
    await expect(rows(page).nth(1).getByTestId('builder-reps')).toHaveText('5×');
    await expect(rows(page).nth(2)).toContainText('Ramp down');

    // Placed blocks stay closed; tapping one opens its editor inside the list.
    const editor = page.locator('app-builder-inspector');
    await expect(editor).toHaveCount(0);
    await rows(page).nth(0).getByTestId('builder-row').getByRole('button').first().click();
    await expect(editor).toHaveCount(1);
    await expect(rows(page).nth(0).locator('app-builder-inspector')).toBeVisible();
    const start = editor.getByLabel('Start', { exact: true });
    const before = Number(await start.inputValue());
    await editor.getByRole('button', { name: 'Raise by 5%' }).first().click();
    await expect(start).toHaveValue(String(before + 5));
    await editor.getByLabel('Name (optional)').fill('Spin up');
    await editor.getByLabel('Name (optional)').blur();
    await expect(rows(page).nth(0)).toContainText('Spin up');
    await editor.getByRole('button', { name: /^Z3 / }).click();
    await expect(editor.getByLabel('End', { exact: true })).not.toHaveValue('75');
    await page.screenshot({ path: `${SHOTS}/${p}-3-editing.png` });

    // Tapping the open row again closes its editor.
    await rows(page).nth(0).getByTestId('builder-row').getByRole('button').first().click();
    await expect(editor).toHaveCount(0);

    // Rounds change right in the repeat card.
    await page.getByRole('button', { name: 'More rounds' }).first().click();
    await expect(page.getByTestId('builder-reps')).toHaveText('6×');

    // A step added to a repeat stays closed.
    await page.getByRole('button', { name: /Add step/ }).click();
    await expect(rows(page).nth(1).getByTestId('builder-row')).toHaveCount(3);
    await expect(editor).toHaveCount(0);

    // The text editor is still there and reflects the blocks; a tap on a shape appends it.
    await page.getByRole('tab', { name: 'Text' }).click();
    await expect(page.getByTestId('builder-notation')).toHaveValue(/6x\(/);
    await shape(page, 'EASY').click();
    await page.getByRole('tab', { name: 'Blocks' }).click();
    await expect(rows(page)).toHaveCount(4);
    await expect(rows(page).nth(3)).toContainText('Recovery');

    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/${p}-4-built.png` });
    expect(problems.errors).toEqual([]);
  });

  test('drags shapes into the list and reorders blocks by the grip', async ({ page, problems }) => {
    const list = page.getByTestId('builder-items');

    // Drag a shape into the empty list, then another below it.
    await dragTo(page, shape(page, 'STEADY'), list);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.locator('app-builder-inspector')).toHaveCount(0);
    await dragTo(page, shape(page, 'SPRINTS'), rows(page).nth(0), 'below');
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).nth(1).getByTestId('builder-repeat')).toBeVisible();

    // Move the sprints above the steady block with the grip.
    await dragTo(page, rows(page).nth(1).getByTestId('builder-grip'), rows(page).nth(0));
    await expect(rows(page).nth(0).getByTestId('builder-repeat')).toBeVisible();
    await expect(rows(page).nth(1)).toContainText('Steady');
    expect(problems.errors).toEqual([]);
  });

  test('drops shapes on the graph, before or after the block under the pointer', async ({
    page,
    problems,
  }, info) => {
    const plot = page.getByTestId('builder-profile-plot');
    await dragTo(page, shape(page, 'STEADY'), plot);
    await expect(rows(page)).toHaveCount(1);

    // Hovering shows where it lands, in the graph and in the list.
    const tile = (await shape(page, 'SPRINTS').boundingBox())!;
    const box = (await plot.boundingBox())!;
    await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 10, box.y + box.height / 2, { steps: 12 });
    await expect(page.getByTestId('builder-drag-ghost')).toBeVisible();
    await expect(page.getByTestId('builder-drop-marker')).toBeVisible();
    await expect(page.getByTestId('builder-drop-line')).toHaveCount(1);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-5-drop-on-graph.png` });
    await page.mouse.up();
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).nth(1).getByTestId('builder-repeat')).toBeVisible();

    // Dropped on the left part of the graph: goes first.
    await dragTo(page, shape(page, 'RAMP_UP'), plot, 'left');
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).nth(0)).toContainText('Ramp up');
    await expect(page.getByTestId('builder-drag-ghost')).toHaveCount(0);
    expect(problems.errors).toEqual([]);
  });

  test('marks the landing spot on the graph exactly at the bar it goes before', async ({
    page,
    problems,
  }) => {
    // Many short bars (sprints, pyramid): where a share of the time would drift from the bars.
    for (const key of ['SPRINTS', 'PYRAMID', 'SPRINTS', 'STEADY']) {
      await shape(page, key).click();
      await page.getByTestId('builder-slot').last().click();
    }
    const plot = page.getByTestId('builder-profile-plot');
    await shape(page, 'EASY').hover();
    const box = (await plot.boundingBox())!;
    await page.mouse.down();
    for (const x of [0.3, 0.55, 0.8]) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height / 2, { steps: 6 });
      const marker = (await page.getByTestId('builder-drop-marker').boundingBox())!;
      // The marker sits in a gap between two bars: never over a bar.
      const overBar = await page.evaluate(
        (mx) => {
          return Array.from(document.querySelectorAll('.bar')).some((b) => {
            const r = b.getBoundingClientRect();
            return mx > r.left + 1 && mx < r.right - 1;
          });
        },
        marker.x + marker.width / 2,
      );
      expect(overBar, `marker over a bar at ${x}`).toBe(false);
    }
    await page.mouse.up();
    expect(problems.errors).toEqual([]);
  });

  test('keeps the graph and the shapes in view while the blocks scroll', async ({
    page,
    problems,
  }, info) => {
    await page.getByTestId('builder-template-SWEET_SPOT').click();
    await page.getByTestId('builder-template-SWEET_SPOT').waitFor({ state: 'detached' });
    for (const key of ['PYRAMID', 'PYRAMID']) {
      await shape(page, key).click();
      await page.getByTestId('builder-slot').last().click();
    }
    await rows(page).last().scrollIntoViewIfNeeded();
    await expect(page.getByTestId('builder-profile-plot')).toBeInViewport();
    await expect(shape(page, 'RAMP_UP')).toBeInViewport();
    await expect(rows(page).first()).not.toBeInViewport();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-6-scrolled.png` });
    expect(problems.errors).toEqual([]);
  });

  test('keeps every shape on screen on a narrow phone', async ({ page, problems }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const tiles = page.locator('[data-testid^="builder-shape-"]');
    await expect(tiles).toHaveCount(10);
    for (const tile of await tiles.all()) await expect(tile).toBeInViewport();
    // The dock sits above the tab bar.
    const dock = (await page.locator('app-builder-shape-deck .deck').boundingBox())!;
    const tabbar = (await page.locator('.tabbar').boundingBox())!;
    expect(dock.y + dock.height).toBeLessThanOrEqual(tabbar.y + 1);
    await shape(page, 'PYRAMID').click();
    await page.getByTestId('builder-slot').click();
    await expect(rows(page)).toHaveCount(9);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/mobile-320-pyramid.png`, fullPage: false });
    expect(problems.errors).toEqual([]);
  });
});
