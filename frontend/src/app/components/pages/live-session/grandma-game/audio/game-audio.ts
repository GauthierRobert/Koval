import { EventKind } from '../engine/race-events';

/** A sound that could not start within this long is dropped, not played late, ms. */
const LATE_MS = 250;

/**
 * Tiny synthesised sound effects (Web Audio, no asset files). Every call is best-effort:
 * browsers without audio, or that block it before a user gesture, simply stay silent.
 */
export class GameAudio {
  private ctx?: AudioContext;
  /** Every sound goes through it: muting silences what is already playing too. */
  private master?: GainNode;
  private silent = false;

  get muted(): boolean {
    return this.silent;
  }

  set muted(muted: boolean) {
    this.silent = muted;
    const { ctx, master } = this;
    if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.01);
  }

  bell(): void {
    [0, 0.18].forEach((t) => this.tone(1760, t, 0.35, 'triangle', 0.22));
  }

  /** Attack: rising whoosh and a cheeky horn. */
  attack(): void {
    this.slide(300, 900, 0, 0.5, 'sawtooth', 0.06);
    [784, 988].forEach((f, i) => this.tone(f, 0.5 + i * 0.14, 0.12, 'square', 0.06));
  }

  /** Caught her / unlocked an outfit: a short fanfare. */
  fanfare(): void {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
      this.tone(f, i * 0.1, i === 5 ? 0.4 : 0.1, 'triangle', 0.1),
    );
  }

  rocket(): void {
    this.noise(0.6, 0.12, 400);
  }

  event(kind: EventKind): void {
    switch (kind) {
      case 'cows':
      case 'highlandCows':
        this.slide(180, 120, 0, 0.9, 'sawtooth', 0.12);
        break;
      case 'elephants':
        // A trumpet: up, a wobble, and away.
        this.slide(260, 520, 0, 0.35, 'sawtooth', 0.1);
        this.slide(520, 420, 0.35, 0.5, 'sawtooth', 0.09);
        break;
      case 'camels':
        this.slide(140, 95, 0, 0.7, 'sawtooth', 0.1);
        break;
      case 'penguins':
        [0, 0.14, 0.28, 0.42].forEach((t) => this.slide(520, 640, t, 0.09, 'square', 0.05));
        break;
      case 'fish':
        [0, 0.12, 0.26].forEach((t, i) =>
          this.slide(500 + i * 180, 900 + i * 180, t, 0.1, 'sine', 0.07),
        );
        break;
      case 'sheep':
        [0, 0.12, 0.24].forEach((t) => this.slide(420, 380, t, 0.1, 'sawtooth', 0.08));
        break;
      case 'geese':
      case 'seagull':
        [0, 0.25, 0.5].forEach((t) => this.slide(900, 600, t, 0.15, 'square', 0.06));
        break;
      case 'iceCream':
        [659, 784, 880, 784, 659, 523, 587, 659].forEach((f, i) =>
          this.tone(f, i * 0.16, 0.14, 'sine', 0.12),
        );
        break;
      case 'spectators':
        this.noise(1.6, 0.1, 1200);
        break;
      case 'cat':
        this.slide(700, 1100, 0, 0.35, 'triangle', 0.08);
        break;
      case 'puncture':
        this.noise(0.8, 0.12, 3000);
        break;
      case 'tractor':
        this.slide(70, 75, 0, 1.6, 'sawtooth', 0.06);
        break;
      case 'marmots':
        [0, 0.35].forEach((t) => this.tone(2400, t, 0.12, 'sine', 0.08));
        break;
      default:
        this.tone(880, 0, 0.12, 'sine', 0.06);
    }
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = this.master = undefined;
  }

  /** Opens the sound card ahead of the ride: the first time takes a browser up to a second. */
  prepare(): void {
    if (this.silent) return;
    try {
      this.open();
    } catch {
      // No audio in this browser: the ride stays silent.
    }
  }

  private open(): { ctx: AudioContext; out: GainNode } {
    const ctx = (this.ctx ??= new AudioContext());
    if (!this.master) {
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
    }
    return { ctx, out: this.master };
  }

  /**
   * Plays a sound made by `make`, which connects its nodes to `out`. A context that sleeps
   * (no click yet, the page in the background) keeps what is scheduled on it and would
   * play it all at once on waking: the sound only plays if the context wakes at once.
   */
  private play(make: (ctx: AudioContext, out: AudioNode) => void): void {
    if (this.silent) return;
    try {
      const { ctx, out } = this.open();
      if (ctx.state === 'running') return make(ctx, out);
      const asked = performance.now();
      void ctx.resume().then(
        () => {
          if (!this.silent && this.ctx === ctx && performance.now() - asked < LATE_MS)
            make(ctx, out);
        },
        () => undefined,
      );
    } catch {
      // No audio in this browser: the ride stays silent.
    }
  }

  private tone(
    freq: number,
    offset: number,
    length: number,
    type: OscillatorType,
    volume: number,
  ): void {
    this.slide(freq, freq, offset, length, type, volume);
  }

  private slide(
    from: number,
    to: number,
    offset: number,
    length: number,
    type: OscillatorType,
    volume: number,
  ): void {
    this.play((ctx, out) => {
      const t = ctx.currentTime + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.linearRampToValueAtTime(to, t + length);
      gain.gain.setValueAtTime(volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + length);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + length + 0.02);
    });
  }

  private noise(length: number, volume: number, cutoff: number): void {
    this.play((ctx, out) => {
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      const gain = ctx.createGain();
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + length);
      src.connect(filter).connect(gain).connect(out);
      src.start(t);
    });
  }
}
