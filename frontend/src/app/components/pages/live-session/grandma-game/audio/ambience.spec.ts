import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Ambience, type AmbienceScene } from './ambience';
import { lengthOf, PIECES } from './ambience-score';

/** A node or a parameter that takes anything, and counts what is started. */
class FakeContext {
  static last: FakeContext | undefined;
  state = 'running';
  currentTime = 0;
  sampleRate = 100;
  destination = this.node();
  /** Oscillators only: birds, bells, piano. */
  notes = 0;
  closed = false;
  /** What each volume was last sent towards, in the order they were made. */
  volumes: number[] = [];

  constructor() {
    FakeContext.last = this;
  }
  private node(onStart: () => void = () => undefined, volume = false): never {
    const at = this.volumes?.length ?? 0;
    if (volume) this.volumes.push(0);
    const param = () => ({
      value: 0,
      setValueAtTime: () => undefined,
      linearRampToValueAtTime: () => undefined,
      exponentialRampToValueAtTime: () => undefined,
      cancelScheduledValues: () => undefined,
      setTargetAtTime: (to: number) => {
        if (volume) this.volumes[at] = to;
      },
    });
    const made: Record<string, unknown> = {
      connect: (to: unknown) => to,
      start: onStart,
      stop: () => undefined,
    };
    for (const name of ['gain', 'frequency', 'Q', 'pan', 'playbackRate']) made[name] = param();
    return made as never;
  }
  resume = () => Promise.resolve();
  close = () => {
    this.closed = true;
    return Promise.resolve();
  };
  createGain = () => this.node(undefined, true);
  createBiquadFilter = () => this.node();
  createConvolver = () => this.node();
  createStereoPanner = () => this.node();
  createBufferSource = () => this.node();
  createOscillator = () => this.node(() => this.notes++);
  createBuffer = (_: number, length: number) => ({
    getChannelData: () => new Float32Array(length),
  });
}

const RIDE: AmbienceScene = {
  region: 'toscana',
  ambiance: 'day',
  speed: 8,
  pedalling: true,
  playing: true,
};

describe('Ambience', () => {
  let ambience: Ambience;
  const pass = (seconds: number) => {
    for (let i = 0; i < seconds * 2; i++) {
      FakeContext.last!.currentTime += 0.5;
      vi.advanceTimersByTime(500);
    }
  };

  beforeEach(() => {
    vi.useFakeTimers();
    FakeContext.last = undefined;
    vi.stubGlobal('AudioContext', FakeContext);
    ambience = new Ambience(() => 0.5);
  });
  afterEach(() => {
    ambience.dispose();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('makes no sound before the ride, nor when it is off or muted', () => {
    ambience.update({ ...RIDE, playing: false });
    expect(FakeContext.last).toBeUndefined();
    ambience.muted = true;
    ambience.update(RIDE);
    expect(FakeContext.last).toBeUndefined();
    ambience.muted = false;
    ambience.soundscape = 'off';
    ambience.update(RIDE);
    expect(FakeContext.last).toBeUndefined();
  });

  it('sings, then plays a piece, then rests for minutes', () => {
    ambience.update({ ...RIDE, region: 'volcano' }); // no birds there: only the piano
    pass(10);
    expect(FakeContext.last!.notes).toBe(0);
    pass(6);
    const played = FakeContext.last!.notes;
    expect(played).toBeGreaterThan(50);
    pass(120);
    expect(FakeContext.last!.notes).toBe(played);
    pass(180);
    expect(FakeContext.last!.notes).toBe(played * 2);
  });

  it('keeps to nature when asked', () => {
    ambience.soundscape = 'nature';
    ambience.update({ ...RIDE, region: 'volcano' });
    pass(60);
    expect(FakeContext.last!.notes).toBe(0);
    ambience.update(RIDE);
    pass(20);
    expect(FakeContext.last!.notes).toBeGreaterThan(5);
  });

  it('goes quiet when the ride is paused, and closes with it', () => {
    ambience.update(RIDE);
    const context = FakeContext.last!;
    expect(context.volumes[0]).toBe(1);
    ambience.update({ ...RIDE, playing: false });
    expect(context.volumes[0]).toBe(0);
    ambience.dispose();
    expect(context.closed).toBe(true);
  });

  it('takes a gust at any time', () => {
    expect(() => ambience.gust(5)).not.toThrow();
    ambience.update(RIDE);
    pass(1);
    expect(() => ambience.gust(5)).not.toThrow();
  });

  it('stays silent without Web Audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(() => ambience.update(RIDE)).not.toThrow();
  });
});

describe('the pieces', () => {
  it('are short, sparse, and within a piano', () => {
    for (const piece of Object.values(PIECES)) {
      expect(lengthOf(piece)).toBeGreaterThan(20);
      expect(lengthOf(piece)).toBeLessThan(60);
      for (const [beat, pitch, length, loud] of piece.notes) {
        expect(beat).toBeGreaterThanOrEqual(0);
        expect(pitch).toBeGreaterThan(30);
        expect(pitch).toBeLessThan(90);
        expect(length).toBeGreaterThan(0);
        expect(loud).toBeLessThanOrEqual(1);
      }
    }
  });
});
