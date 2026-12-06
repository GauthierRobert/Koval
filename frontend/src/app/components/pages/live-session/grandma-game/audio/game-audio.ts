import { EventKind } from '../engine/race-events';

/**
 * Tiny synthesised sound effects (Web Audio, no asset files). Every call is best-effort:
 * browsers without audio, or that block it before a user gesture, simply stay silent.
 */
export class GameAudio {
  private ctx?: AudioContext;
  muted = false;

  bell(): void {
    [0, 0.18].forEach((t) => this.tone(1760, t, 0.35, 'triangle', 0.22));
  }

  lap(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.12, 0.25, 'square', 0.08));
  }

  /** Crunchy little pling for a cookie. */
  cookie(): void {
    this.tone(1318, 0, 0.08, 'sine', 0.09);
    this.tone(1976, 0.06, 0.12, 'sine', 0.07);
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
        this.slide(180, 120, 0, 0.9, 'sawtooth', 0.12);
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
    this.ctx = undefined;
  }

  private context(): AudioContext | null {
    if (this.muted) return null;
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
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
    const ctx = this.context();
    if (!ctx) return;
    const t = ctx.currentTime + offset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.linearRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  private noise(length: number, volume: number, cutoff: number): void {
    const ctx = this.context();
    if (!ctx) return;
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
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t);
  }
}
