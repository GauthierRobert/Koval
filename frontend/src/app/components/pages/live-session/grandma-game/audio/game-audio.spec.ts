import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameAudio } from './game-audio';

/** Just enough of Web Audio to count what is scheduled and read the master volume. */
class FakeContext {
  static last: FakeContext | undefined;
  state: AudioContextState = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = {};
  started = 0;
  masterTarget = 1;
  private gains = 0;
  private waiting: (() => void)[] = [];

  constructor() {
    FakeContext.last = this;
  }

  resume(): Promise<void> {
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  wake(): void {
    this.state = 'running';
    this.waiting.splice(0).forEach((resolve) => resolve());
  }

  close(): Promise<void> {
    return Promise.resolve();
  }

  createGain() {
    const master = this.gains++ === 0;
    return {
      gain: {
        setValueAtTime: () => undefined,
        exponentialRampToValueAtTime: () => undefined,
        setTargetAtTime: (value: number) => {
          if (master) this.masterTarget = value;
        },
      },
      connect: (to: unknown) => to,
    };
  }

  createOscillator() {
    return {
      type: 'sine',
      frequency: { setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined },
      connect: (to: unknown) => to,
      start: () => this.started++,
      stop: () => undefined,
    };
  }
}

describe('GameAudio', () => {
  beforeEach(() => {
    FakeContext.last = undefined;
    vi.stubGlobal('AudioContext', FakeContext);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('plays through one master volume, which muting turns down', () => {
    const audio = new GameAudio();
    audio.bell();
    const ctx = FakeContext.last!;
    expect(ctx.started).toBe(2);
    audio.muted = true;
    expect(ctx.masterTarget).toBe(0);
    audio.fanfare();
    expect(ctx.started).toBe(2);
    audio.muted = false;
    expect(ctx.masterTarget).toBe(1);
    audio.bell();
    expect(ctx.started).toBe(4);
  });

  it('plays a sound once a sleeping context wakes at once', async () => {
    const audio = new GameAudio();
    audio.bell();
    const ctx = FakeContext.last!;
    ctx.state = 'suspended';
    const before = ctx.started;
    audio.bell();
    expect(ctx.started).toBe(before);
    ctx.wake();
    await Promise.resolve();
    expect(ctx.started).toBe(before + 2);
  });

  it('drops the sounds asked for while the context slept for long', async () => {
    const audio = new GameAudio();
    audio.bell();
    const ctx = FakeContext.last!;
    ctx.state = 'suspended';
    const before = ctx.started;
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValue(1000);
    audio.attack();
    audio.fanfare();
    now.mockReturnValue(9000);
    ctx.wake();
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.started).toBe(before);
    now.mockRestore();
  });

  it('stays silent without Web Audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(() => new GameAudio().bell()).not.toThrow();
  });
});
