import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Course } from '../sketch/sketch-course';
import { EMPTY_COURSE } from '../sketch/sketch-course';
import type { SceneOptions } from '../sketch/sketch-scene';
import type { RideState } from '../sketch/sketch-world';
import { loadedShare } from './loading-steps';
import { Ride3dFiles } from './ride3d-files';
import { Ride3dScene } from './ride3d-scene';

const COURSE = { ...EMPTY_COURSE, id: 'ride-1', length: 10 } as Course;
const OPTIONS: SceneOptions = {
  quality: 'medium',
  ambiance: 'day',
  maxFps: 60,
  outfits: ['goldenBike'],
};
const STATE = { riderD: 12, speed: 8 } as Omit<RideState, 'at'>;

describe('Ride3dScene', () => {
  let stage: HTMLElement;
  let scene: Ride3dScene;
  let posted: { type: string; [key: string]: unknown }[];
  const changed = vi.fn();
  const failed = vi.fn();
  const met = vi.fn();

  const frame = () => stage.querySelector('iframe')!;
  const say = (data: object, from: Window | null = frame().contentWindow) =>
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { koval: 'ride3d', ...data },
        origin: location.origin,
        source: from,
      }),
    );

  beforeEach(() => {
    vi.useFakeTimers();
    changed.mockReset();
    failed.mockReset();
    stage = document.createElement('div');
    document.body.append(stage);
    const here = Object.assign(new Ride3dFiles(), { ready: true });
    scene = new Ride3dScene(changed, failed, undefined, met, here);
    scene.start(stage, COURSE, OPTIONS);
    posted = [];
    vi.spyOn(frame().contentWindow!, 'postMessage').mockImplementation(((text: string) => {
      posted.push(JSON.parse(text));
    }) as typeof window.postMessage);
  });

  afterEach(() => {
    scene.dispose();
    stage.remove();
    vi.useRealTimers();
  });

  it('keeps settings and road until the engine is awake, then sends them in order', () => {
    scene.report(STATE);
    expect(posted).toEqual([]);
    say({ type: 'awake' });
    expect(posted.map((m) => m.type)).toEqual(['settings', 'course']);
    expect(posted[0]['settings']).toMatchObject({ ambiance: 'day', maxFps: 60, outfits: 4 });
    scene.report(STATE);
    expect(posted.at(-1)).toMatchObject({ type: 'state', state: { riderD: 12 } });
  });

  it('is loading until the first frame is drawn', () => {
    expect(scene.loading).toBe(loadedShare('engine', 0));
    say({ type: 'progress', step: 'world', done: 0.5 });
    say({ type: 'progress', step: 'world', done: 0.2 });
    expect(scene.loading).toBe(loadedShare('world', 0.5));
    expect(scene.step).toBe('world');
    say({ type: 'drawn' });
    expect(scene.loading).toBeNull();
  });

  it('opens its frame once the engine is here, unless the ride was left meanwhile', async () => {
    let come: (all: boolean) => void = () => undefined;
    const files = new Ride3dFiles();
    vi.spyOn(files, 'load').mockReturnValue(new Promise((resolve) => (come = resolve)));
    const other = document.createElement('div');
    const late = new Ride3dScene(changed, failed, undefined, met, files);
    late.start(other, COURSE, OPTIONS);
    expect([late.step, other.childElementCount]).toEqual(['files', 0]);
    late.teardown();
    come(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(other.childElementCount).toBe(0);
    late.start(other, COURSE, OPTIONS);
    come(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(other.querySelector('iframe')).not.toBeNull();
    late.dispose();
  });

  it('tells the wonders it knows', () => {
    say({ type: 'wonder', kind: 'whales' });
    say({ type: 'wonder', kind: 'unicorn' });
    expect(met.mock.calls).toEqual([['whales']]);
  });

  it('sends a setting only when it changes', () => {
    say({ type: 'awake' });
    posted.length = 0;
    scene.update({ visible: true, maxFps: 60 });
    expect(posted).toEqual([]);
    scene.update({ visible: false, maxFps: 60 });
    expect(posted).toHaveLength(1);
  });

  it('hears only its own frame', () => {
    say({ type: 'progress', step: 'road', done: 0.7 }, window);
    expect(scene.step).toBe('engine');
  });

  it('gives up when the engine fails, or says nothing for too long', () => {
    say({ type: 'failed', why: 'no webgl' });
    expect(failed).toHaveBeenCalledWith('no webgl');
    expect(stage.querySelector('iframe')).toBeNull();

    scene.start(stage, COURSE, OPTIONS);
    vi.advanceTimersByTime(46_000);
    expect(failed).toHaveBeenCalledTimes(2);
  });

  it('waits as long as it takes once it draws', () => {
    say({ type: 'drawn' });
    vi.advanceTimersByTime(600_000);
    expect(failed).not.toHaveBeenCalled();
  });
});
