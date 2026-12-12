import { describe, expect, it } from 'vitest';
import { FillBatch } from './sketch-batch';
import type { Ctx } from './sketch-ink';

/** A canvas context that only writes down the fills it is asked for. */
function recorder() {
  const fills: { color: string; alpha: number; shapes: number }[] = [];
  let shapes = 0;
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    beginPath: () => (shapes = 0),
    moveTo: () => shapes++,
    lineTo: () => undefined,
    closePath: () => undefined,
    arc: () => undefined,
    fill() {
      fills.push({ color: this.fillStyle, alpha: this.globalAlpha, shapes });
    },
  };
  return { ctx: ctx as unknown as Ctx, fills };
}

describe('FillBatch', () => {
  it('paints all the shapes of one colour and opacity in a single fill', () => {
    const { ctx, fills } = recorder();
    const batch = new FillBatch(1);
    for (let i = 0; i < 20; i++) batch.rect(0, '#336699', 1, i * 10, 0, 5, 5);
    batch.disc(0, '#336699', 1, 50, 50, 3);
    batch.flush(ctx);
    expect(fills).toEqual([{ color: '#336699', alpha: 1, shapes: 21 }]);
  });

  it('keeps the layers in order whatever order the shapes came in', () => {
    const { ctx, fills } = recorder();
    const batch = new FillBatch(3);
    batch.quad(2, '#road00', 1, [0, 1, 0, 1], 0, 1);
    batch.quad(0, '#field0', 1, [0, 1, 0, 1], 0, 1);
    batch.quad(1, '#verge0', 1, [0, 1, 0, 1], 0, 1);
    batch.quad(0, '#field0', 1, [0, 1, 0, 1], 1, 2);
    batch.flush(ctx);
    expect(fills.map((f) => f.color)).toEqual(['#field0', '#verge0', '#road00']);
    expect(fills[0].shapes).toBe(2);
  });

  it('shares a fill between opacities a hair apart and drops the invisible', () => {
    const { ctx, fills } = recorder();
    const batch = new FillBatch(1);
    batch.rect(0, '#ffffff', 0.501, 0, 0, 1, 1);
    batch.rect(0, '#ffffff', 0.499, 2, 0, 1, 1);
    batch.rect(0, '#ffffff', 0.001, 4, 0, 1, 1);
    batch.rect(0, '#ffffff', 1, 6, 0, 0, 1);
    batch.flush(ctx);
    expect(fills).toEqual([{ color: '#ffffff', alpha: 0.5, shapes: 2 }]);
    expect(ctx.globalAlpha).toBe(1);
  });

  it('starts empty again after a flush', () => {
    const { ctx, fills } = recorder();
    const batch = new FillBatch(1);
    batch.rect(0, '#000000', 1, 0, 0, 1, 1);
    batch.flush(ctx);
    expect(batch.empty).toBe(true);
    batch.flush(ctx);
    expect(fills.length).toBe(1);
  });
});
