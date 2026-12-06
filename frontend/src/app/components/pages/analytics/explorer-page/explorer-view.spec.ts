import { describe, expect, it } from 'vitest';
import {
  ExplorerResponse,
  ExplorerSession,
} from '../../../../services/performance-analytics.service';
import { niceStep } from './explorer-geometry';
import { metricDef } from './explorer-metrics';
import { buildExplorerView, DEFAULT_CONFIG } from './explorer-view';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 5, 30);
const session = (
  i: number,
  metrics: ExplorerSession['metrics'],
  sport: ExplorerSession['sport'] = 'CYCLING',
): ExplorerSession => ({
  sessionId: `s${i}`,
  completedAt: new Date(NOW - (30 - i) * DAY).toISOString(),
  sport,
  title: `Ride ${i}`,
  race: false,
  metrics,
});
const data = (sessions: ExplorerSession[]): ExplorerResponse => ({
  from: '2025-06-30',
  to: '2026-06-30',
  metrics: [],
  sessions,
  pendingRides: 0,
});

describe('metric definitions', () => {
  it('derives translation keys from the metric key', () => {
    expect(metricDef('intensityFactor').labelKey).toBe('EXPLORER.METRIC_INTENSITY_FACTOR');
    expect(metricDef('best5min').labelKey).toBe('EXPLORER.METRIC_BEST_5MIN');
    expect(metricDef('durability1000').labelKey).toBe('EXPLORER.METRIC_DURABILITY_1000');
  });
});

describe('niceStep', () => {
  it('rounds to 1, 2, 2.5 or 5 × 10^n', () => {
    expect(niceStep(100, 4)).toBe(25);
    expect(niceStep(7, 4)).toBe(2);
    expect(niceStep(0, 4)).toBe(1);
  });
});

describe('buildExplorerView', () => {
  const rising = Array.from({ length: 10 }, (_, i) =>
    session(i, { tss: 50 + i * 5, duration: 3600 + i * 360 }),
  );

  it('draws a trend with a rising headline', () => {
    const view = buildExplorerView(data(rising), DEFAULT_CONFIG, NOW);
    expect(view.plotted).toBe(10);
    expect(view.geometry!.dots).toHaveLength(10);
    expect(view.geometry!.linePath.startsWith('M')).toBe(true);
    expect(view.headline!.key).toBe('EXPLORER.HEADLINE_TREND_UP');
    expect(view.summary!.median).toBe('73 TSS');
  });

  it('draws a scatter with a strong correlation', () => {
    const view = buildExplorerView(data(rising), { ...DEFAULT_CONFIG, chartType: 'SCATTER' }, NOW);
    expect(view.x!.key).toBe('duration');
    expect(view.headline!.key).toBe('EXPLORER.HEADLINE_CORRELATION_STRONG');
    expect(view.geometry!.fitPath).not.toBe('');
  });

  it('draws a distribution', () => {
    const view = buildExplorerView(
      data(rising),
      { ...DEFAULT_CONFIG, chartType: 'DISTRIBUTION' },
      NOW,
    );
    expect(view.geometry!.bars.length).toBeGreaterThan(0);
    expect(view.headline!.key).toBe('EXPLORER.HEADLINE_DISTRIBUTION');
  });

  it('counts sessions per metric after filters, and has no geometry without points', () => {
    const sessions = [...rising, session(20, { tss: 40 }, 'RUNNING')];
    const view = buildExplorerView(
      data(sessions),
      { ...DEFAULT_CONFIG, sports: ['RUNNING'], metric: 'avgPower' },
      NOW,
    );
    expect(view.filtered).toBe(1);
    expect(view.counts.tss).toBe(1);
    expect(view.counts.avgPower).toBe(0);
    expect(view.geometry).toBeNull();
  });
});
