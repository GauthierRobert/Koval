import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FitRecord } from '../../../../services/metrics.service';
import { ChartViewWindow } from './fit-timeseries-chart-view-window';
import { ChartBrush } from './fit-timeseries-chart-brush';
import { ChartHoverState, tooltipAnchor } from './fit-timeseries-chart-hover';
import { ChartSeries } from './fit-timeseries-chart-series';
import {
  ChartInteractionController,
  ChartInteractionHost,
} from './fit-timeseries-chart-interaction';

const rec = (timestamp: number, extra: Partial<FitRecord> = {}): FitRecord =>
  ({
    timestamp,
    power: 200,
    speed: 8,
    cadence: 0,
    heartRate: 0,
    distance: 0,
    ...extra,
  }) as FitRecord;
const ride = (n: number) => Array.from({ length: n }, (_, i) => rec(1000 + i));
const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

describe('ChartViewWindow', () => {
  it('applies a clamped window and snaps back to the full ride', () => {
    const view = new ChartViewWindow();
    expect(view.apply(0, 0, 10)).toBe(false);
    expect(view.apply(600, 100, 200)).toBe(true);
    expect(view.isZoomed()).toBe(true);
    expect(view.bounds(600)).toEqual([100, 200]);
    view.apply(600, -50, 900);
    expect(view.isZoomed()).toBe(false);
    expect(view.bounds(600)).toEqual([0, 600]);
  });

  it('pans by the dragged fraction of the plot width', () => {
    const view = new ChartViewWindow();
    view.apply(600, 100, 200);
    view.beginPan(500, 600);
    expect(view.panning).toBe(true);
    // Dragging right by half the plot moves the window half a span earlier.
    expect(view.panWindow(550, { mL: 0, cW: 100, cursorX: 0 })).toEqual([50, 150]);
    expect(view.panWindow(550, null)).toBeNull();
    expect(view.endPan()).toBe(true);
    expect(view.endPan()).toBe(false);
    expect(view.panWindow(550, { mL: 0, cW: 100, cursorX: 0 })).toBeNull();
  });
});

describe('ChartBrush', () => {
  it('orders and clamps a pinned range', () => {
    const brush = new ChartBrush();
    expect(brush.select(50, -3, 20)).toEqual({ startIdx: 0, endIdx: 19 });
    expect(brush.range).toEqual({ startIdx: 0, endIdx: 19 });
  });

  it('a drag that never moved reports a click; clear says whether there was a selection', () => {
    const brush = new ChartBrush();
    brush.beginDrag(4);
    expect(brush.dragging).toBe(true);
    expect(brush.endDrag()).toBe(false);
    brush.beginDrag(4);
    brush.extend(2);
    expect(brush.endDrag()).toBe(true);
    expect(brush.range).toEqual({ startIdx: 2, endIdx: 4 });
    expect(brush.clear()).toBe(true);
    expect(brush.clear()).toBe(false);
  });

  it('computes stats and a zero rect when the stack is not rendered', () => {
    const brush = new ChartBrush();
    const records = ride(100);
    brush.select(10, 20, records.length);
    expect(brush.updateStats(records)).not.toBeNull();
    brush.updateRect(records, null, { start: null, end: null });
    expect(brush.widthPx()).toBe(0);
    brush.updateRect(records, 800, { start: null, end: null });
    expect(brush.widthPx()).toBeGreaterThan(0);
  });
});

describe('tooltip hover', () => {
  it('anchors on the scrub line, clamped inside the stack, above the primary lane', () => {
    const stack = rect(100, 50, 400, 300);
    const canvas = rect(100, 60, 400, 100);
    const a = tooltipAnchor({
      canvasRect: canvas,
      stackRect: stack,
      sampleX: 600,
      primaryRect: null,
      primaryCurve: null,
    });
    expect(a).toEqual({ x: 392, y: 2 });
    const b = tooltipAnchor({
      canvasRect: canvas,
      stackRect: stack,
      sampleX: 200,
      primaryRect: canvas,
      primaryCurve: { value: 100, min: 0, max: 200, swimming: false },
    });
    // 6 + (100 - 12) * 0.5 = 50 inside the lane, 10 below the stack top, 50 above the curve.
    expect(b).toEqual({ x: 200, y: 10 });
  });

  it('only reports a hovered index when it changes', () => {
    const hover = new ChartHoverState();
    expect(hover.claimEmit(null)).toBe(false);
    expect(hover.claimEmit(3)).toBe(true);
    expect(hover.claimEmit(3)).toBe(false);
    hover.idx.set(3);
    hover.rows.set([{ label: 'a', value: '1', color: '' }]);
    hover.shift.set(12);
    hover.hide();
    expect(hover.rows()).toEqual([]);
    expect(hover.shift()).toBe(12);
    hover.reset();
    expect(hover.shift()).toBe(0);
  });
});

describe('ChartSeries', () => {
  it('detects channels and downsamples', () => {
    const series = new ChartSeries();
    series.update(ride(120), 'CYCLING');
    expect(series.hasPower).toBe(true);
    expect(series.hasSpeed).toBe(true);
    expect(series.hasCadence).toBe(false);
    expect(series.downsampled.length).toBeGreaterThan(0);
  });
});

describe('ChartInteractionController', () => {
  let host: ChartInteractionHost;
  let ctrl: ChartInteractionController;
  const stackEl = {
    getBoundingClientRect: () => rect(0, 0, 800, 300),
    offsetWidth: 800,
  } as unknown as HTMLElement;

  beforeEach(() => {
    host = {
      records: ride(601),
      showTooltip: true,
      enableBrush: true,
      desktop: true,
      stack: () => stackEl,
      redraw: vi.fn(),
      hoverAt: vi.fn(),
      readAt: vi.fn(),
      clearHover: vi.fn(),
      selectionChanged: vi.fn(),
      selectionStatsChanged: vi.fn(),
    };
    ctrl = new ChartInteractionController(host);
  });

  afterEach(() => vi.restoreAllMocks());

  it('highlights a range: selects it, zooms around it and reports stats', () => {
    ctrl.highlight({ startIdx: 300, endIdx: 200 });
    expect(ctrl.brush.range).toEqual({ startIdx: 200, endIdx: 300 });
    expect(ctrl.view.bounds(600)).toEqual([150, 350]);
    expect(host.selectionStatsChanged).toHaveBeenCalledWith(expect.anything());
    expect(ctrl.brush.widthPx()).toBeGreaterThan(0);
    expect(host.redraw).toHaveBeenCalled();
  });

  it('Escape clears a selection and emits null once', () => {
    ctrl.highlight({ startIdx: 10, endIdx: 20 });
    ctrl.onKeyDown(new KeyboardEvent('keydown', { key: 'Escape' }));
    ctrl.onKeyDown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.selectionChanged).toHaveBeenCalledTimes(1);
    expect(host.selectionChanged).toHaveBeenCalledWith(null);
  });

  it('reads, selects and zooms with the keyboard', () => {
    const press = (key: string, init: KeyboardEventInit = {}) =>
      ctrl.onChartKey(new KeyboardEvent('keydown', { key, cancelable: true, ...init }));
    press('End');
    expect(host.readAt).toHaveBeenLastCalledWith(600);
    ctrl.hover.idx.set(300);
    press('ArrowRight', { shiftKey: true });
    const range = ctrl.brush.range;
    expect(range?.startIdx).toBe(300);
    expect(range?.endIdx).toBeGreaterThan(300);
    expect(host.selectionChanged).toHaveBeenLastCalledWith(range);
    press('+');
    expect(ctrl.view.isZoomed()).toBe(true);
    press('0');
    expect(ctrl.view.isZoomed()).toBe(false);
    press('Escape');
    expect(ctrl.brush.active).toBe(false);
    expect(host.clearHover).toHaveBeenCalled();
  });

  it('mouseup after a pan only ends the pan', () => {
    ctrl.onMouseDown({
      button: 0,
      ctrlKey: true,
      metaKey: false,
      clientX: 10,
      preventDefault: vi.fn(),
    } as unknown as MouseEvent);
    expect(ctrl.view.panning).toBe(true);
    ctrl.onWindowMouseUp();
    expect(ctrl.view.panning).toBe(false);
    expect(host.selectionChanged).not.toHaveBeenCalled();
  });

  it('ignores mouse down when not on desktop', () => {
    ctrl = new ChartInteractionController({ ...host, desktop: false });
    ctrl.onMouseDown({ button: 0, ctrlKey: true } as unknown as MouseEvent);
    expect(ctrl.view.panning).toBe(false);
  });

  it('resetZoom is a no-op at full range and restores it when zoomed', () => {
    ctrl.resetZoom();
    expect(host.redraw).not.toHaveBeenCalled();
    ctrl.applyView(100, 200);
    vi.mocked(host.redraw).mockClear();
    ctrl.resetZoom();
    expect(ctrl.view.isZoomed()).toBe(false);
    expect(host.redraw).toHaveBeenCalledOnce();
  });

  it('exposes the zoom window to the touch controller', () => {
    ctrl.applyView(100, 200);
    const touch = ctrl.touchHost();
    expect(touch.isZoomed).toBe(true);
    expect(touch.viewStartSec).toBe(100);
    expect(touch.recordCount).toBe(601);
    expect(touch.fullDurationSec()).toBe(600);
  });
});
