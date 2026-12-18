import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SketchEngine, SketchMessage, SketchSettings } from './sketch-engine';
import { HostOptions, startSketch } from './sketch-host';

/** What the engine on the page was told (it draws nothing here). */
const handled: SketchMessage[] = [];

/** A worker that takes messages and fails when the test says so. */
class FakeWorker {
  static last: FakeWorker;
  readonly posted: SketchMessage[] = [];
  terminated = false;
  private readonly listeners = new Map<string, (event: unknown) => void>();
  constructor() {
    FakeWorker.last = this;
  }
  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, listener);
  }
  postMessage(msg: SketchMessage): void {
    this.posted.push(msg);
  }
  terminate(): void {
    this.terminated = true;
  }
  fail(): void {
    this.listeners.get('error')?.(new Event('error'));
  }
}

const settings = { quality: 'high' } as unknown as SketchSettings;
const options = (): HostOptions => ({
  width: 800,
  height: 600,
  dpr: 1,
  reducedMotion: false,
  settings,
});

describe('startSketch', () => {
  let canvas: HTMLCanvasElement;

  beforeEach(() => {
    handled.length = 0;
    vi.spyOn(SketchEngine.prototype, 'handle').mockImplementation((msg) => {
      handled.push(msg);
    });
    canvas = document.createElement('canvas');
    document.body.append(canvas);
    canvas.transferControlToOffscreen = () => ({}) as OffscreenCanvas;
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('OffscreenCanvas', class {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('draws in a worker when the browser can, and passes it every message', () => {
    const host = startSketch(canvas, options(), () => undefined);
    host.send({ type: 'resize', width: 400, height: 300, dpr: 2 });
    expect(host.threaded).toBe(true);
    expect(FakeWorker.last.posted.map((m) => m.type)).toEqual(['init', 'resize']);
    expect(handled).toEqual([]);
  });

  it('draws on the page when there is no worker canvas', () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    const host = startSketch(canvas, options(), () => undefined);
    expect(host.threaded).toBe(false);
    expect(handled.map((m) => m.type)).toEqual(['init']);
  });

  it('starts again on the page, at the latest size and settings, when the worker fails', () => {
    const host = startSketch(canvas, options(), () => undefined);
    const dimmed = { quality: 'low' } as unknown as SketchSettings;
    host.send({ type: 'resize', width: 400, height: 300, dpr: 2 });
    host.send({ type: 'settings', settings: dimmed });
    host.send({ type: 'motion', reduced: true });
    host.send({ type: 'capture', id: 1 });

    FakeWorker.last.fail();

    expect(host.threaded).toBe(false);
    expect(FakeWorker.last.terminated).toBe(true);
    // The first canvas belongs to the dead worker for good.
    expect(canvas.isConnected).toBe(false);
    const [init, ...replayed] = handled;
    expect(init).toMatchObject({
      type: 'init',
      width: 400,
      height: 300,
      dpr: 2,
      reducedMotion: true,
      settings: dimmed,
    });
    expect((init as { canvas: unknown }).canvas).toBe(document.querySelector('canvas'));
    // A photo asked of the dead worker is not taken twice.
    expect(replayed.map((m) => m.type).sort()).toEqual(['motion', 'resize', 'settings']);

    host.send({ type: 'resize', width: 200, height: 100, dpr: 1 });
    expect(handled.at(-1)).toEqual({ type: 'resize', width: 200, height: 100, dpr: 1 });
    expect(FakeWorker.last.posted.some((m) => m.type === 'resize' && m.width === 200)).toBe(false);
  });
});
