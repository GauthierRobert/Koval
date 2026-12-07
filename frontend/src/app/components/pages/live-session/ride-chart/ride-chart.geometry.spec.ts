import { describe, expect, it } from 'vitest';
import { WorkoutBlock } from '../../../../models/training.model';
import { LiveMetrics } from '../../../../services/sensor-fusion.util';
import {
  blockPolygon,
  buildRideChart,
  downsample,
  freeRideWindow,
  gridLines,
  layoutBlocks,
  MAX_POWER_POINTS,
  niceMax,
  OPEN_BLOCK_PREVIEW_S,
  RideChartInput,
  smoothPower,
  VIEW_H,
  VIEW_W,
  workoutSpan,
} from './ride-chart.geometry';

const block = (b: Partial<WorkoutBlock>): WorkoutBlock => ({ type: 'STEADY', label: '', ...b });
const samples = (watts: number[]): LiveMetrics[] =>
  watts.map((power) => ({ power, cadence: 90, speed: 30, timestamp: new Date(0) }));

const input = (over: Partial<RideChartInput>): RideChartInput => ({
  blocks: [],
  history: [],
  elapsed: 0,
  currentBlockIndex: 0,
  blockElapsed: 0,
  ftp: 200,
  intensityPercent: 100,
  ...over,
});

describe('layoutBlocks', () => {
  const blocks = [
    block({ durationSeconds: 600, intensityTarget: 60 }),
    block({ type: 'FREE', durationSeconds: 0 }),
    block({ durationSeconds: 300, intensityTarget: 100 }),
    block({ type: 'FREE', durationSeconds: 0 }),
  ];

  it('previews an upcoming open-ended block as 5 minutes', () => {
    const timed = layoutBlocks(blocks, 0, 100, 100);
    expect(timed[1].width).toBe(OPEN_BLOCK_PREVIEW_S);
    expect(timed[3].width).toBe(OPEN_BLOCK_PREVIEW_S);
  });

  it('sizes the current open-ended block to its elapsed time', () => {
    const timed = layoutBlocks(blocks, 1, 420, 1020);
    expect(timed[1]).toMatchObject({ start: 600, width: 420 });
    expect(timed[2].start).toBe(1020);
  });

  it('gives a past open-ended block the time actually spent in it', () => {
    const timed = layoutBlocks(blocks, 2, 60, 600 + 900 + 60);
    expect(timed[1]).toMatchObject({ start: 600, width: 900 });
    expect(timed[2]).toMatchObject({ start: 1500, width: 300 });
  });

  it('scales past blocks to the real time when one was skipped early', () => {
    const timed = layoutBlocks(blocks.slice(0, 1).concat(blocks[2]), 1, 10, 310);
    expect(timed[0].width).toBe(300);
    expect(timed[1].start).toBe(300);
  });

  it('keeps the cursor 30 s from the right edge', () => {
    const timed = layoutBlocks([block({ durationSeconds: 60, intensityTarget: 80 })], 0, 50, 50);
    expect(workoutSpan(timed, 50)).toBe(80);
  });
});

describe('blockPolygon', () => {
  const x = (s: number) => s;
  const y = (v: number) => VIEW_H - v / 4;
  const toValue = (pct: number) => pct * 2;

  it('slopes a ramp from its start to its end target', () => {
    const ramp = block({
      type: 'RAMP',
      durationSeconds: 600,
      intensityStart: 50,
      intensityEnd: 100,
    });
    const shape = blockPolygon({ block: ramp, start: 0, width: 600 }, x, y, toValue);
    expect(shape.points).toBe('0,100 0,75 600,50 600,100');
    expect(shape.maxValue).toBe(200);
    expect(shape.color).toMatch(/^#/);
  });

  it('holds the end value of an extended ramp', () => {
    const ramp = {
      ...block({ type: 'RAMP', durationSeconds: 900, intensityStart: 50, intensityEnd: 100 }),
      extendedSeconds: 300,
    };
    const shape = blockPolygon({ block: ramp, start: 0, width: 900 }, x, y, toValue);
    expect(shape.points).toBe('0,100 0,75 600,50 900,50 900,100');
  });

  it('draws a neutral low band for a block without target', () => {
    const shape = blockPolygon(
      { block: block({ type: 'FREE' }), start: 0, width: 100 },
      x,
      y,
      toValue,
    );
    expect(shape.color).toBeNull();
    expect(shape.points).toBe('0,100 0,92 100,92 100,100');
  });
});

describe('power smoothing and downsampling', () => {
  it('averages over the last 3 seconds', () => {
    expect(smoothPower([300, 0, 0, 90])).toEqual([300, 150, 100, 30]);
  });

  it('caps a 3-hour ride at 600 points and keeps the mean', () => {
    const values = Array.from({ length: 3 * 3600 }, (_, i) => (i % 2 ? 100 : 300));
    const points = downsample(values);
    expect(points).toHaveLength(MAX_POWER_POINTS);
    expect(points.every((p) => p.value === 200)).toBe(true);
    expect(points[0].t).toBeCloseTo(8.5);
  });

  it('keeps short series as they are', () => {
    expect(downsample([1, 2], 600, 10)).toEqual([
      { t: 10, value: 1 },
      { t: 11, value: 2 },
    ]);
  });
});

describe('free ride window', () => {
  it('shows at least 10 minutes, then the last 20', () => {
    expect(freeRideWindow(60)).toEqual({ start: 0, end: 600 });
    expect(freeRideWindow(900)).toEqual({ start: 0, end: 900 });
    expect(freeRideWindow(3600)).toEqual({ start: 2400, end: 3600 });
  });

  it('draws only the power inside the window, with an area under it', () => {
    const g = buildRideChart(input({ history: samples(new Array(3600).fill(150)), elapsed: 3600 }));
    expect(g.free).toBe(true);
    expect(g.powerLine).toMatch(/^M0(\.\d)? /);
    expect(g.powerArea.endsWith('Z')).toBe(true);
    expect(g.cursorX).toBe(VIEW_W);
    expect(g.unit).toBe('W');
  });
});

describe('y scale', () => {
  it('adds 12 % headroom rounded up to the step', () => {
    expect(niceMax(300, 50)).toBe(350);
    expect(niceMax(400, 50)).toBe(450);
    expect(niceMax(120, 10)).toBe(140);
    expect(niceMax(0, 50)).toBe(100);
  });

  it('labels up to 4 round gridlines', () => {
    expect(gridLines(450, 50, 'W').map((l) => l.label)).toEqual([
      '100 W',
      '200 W',
      '300 W',
      '400 W',
    ]);
    expect(gridLines(400, 50, 'W').map((l) => l.label)).toEqual(['100 W', '200 W', '300 W']);
    expect(gridLines(140, 10, '%').map((l) => l.label)).toEqual(['30 %', '60 %', '90 %', '120 %']);
  });

  it('scales targets by FTP and intensity, and uses % without FTP', () => {
    const blocks = [block({ durationSeconds: 600, intensityTarget: 100 })];
    const watts = buildRideChart(
      input({ blocks, intensityPercent: 110, blockElapsed: 10, elapsed: 10 }),
    );
    expect(watts.currentTarget).toBe(220);
    const pct = buildRideChart(
      input({ blocks, ftp: null, history: samples([200]), elapsed: 1, blockElapsed: 1 }),
    );
    expect(pct.unit).toBe('%');
    expect(pct.currentTarget).toBe(100);
    expect(pct.powerLine).toBe('');
    expect(pct.dotTop).toBeNull();
  });
});
