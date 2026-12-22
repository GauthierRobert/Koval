import type { Ambiance } from '../maps/ambiance';
import type { RegionId } from '../maps/world/world-types';
import { lengthOf, PieceId, PIECES } from './ambience-score';

/** What is heard under the ride: nature and a little piano, nature alone, or nothing. */
export const SOUNDSCAPES = ['all', 'nature', 'off'] as const;
export type Soundscape = (typeof SOUNDSCAPES)[number];

/** The life of a region, as it sounds: loudness 0..1 of each, and its piece of music. */
interface Voice {
  wind: number;
  birds: number;
  insects: number;
  water: number;
  /** Bells of a herd far off. */
  bells: number;
  piece: PieceId;
}

const FIELDS: Voice = { wind: 0.5, birds: 1, insects: 0.15, water: 0, bells: 0, piece: 'road' };
const VOICES: Record<RegionId, Voice> = {
  polder: { ...FIELDS, water: 0.3, piece: 'water' },
  flanders: FIELDS,
  ardennes: { ...FIELDS, wind: 0.35 },
  nord: { ...FIELDS, wind: 0.6 },
  toscana: { ...FIELDS, birds: 0.6, insects: 0.8 },
  riviera: { ...FIELDS, birds: 0.5, insects: 0.8, water: 0.6, piece: 'water' },
  lario: { ...FIELDS, water: 0.5, piece: 'water' },
  alpine: { ...FIELDS, birds: 0.7, bells: 1 },
  fjord: { ...FIELDS, wind: 0.8, birds: 0.5, water: 0.6, piece: 'moor' },
  highlands: { ...FIELDS, wind: 0.9, birds: 0.5, piece: 'moor' },
  sakura: { ...FIELDS, insects: 0.45, piece: 'water' },
  jungle: { ...FIELDS, wind: 0.25, insects: 1, water: 0.25 },
  savanna: { ...FIELDS, birds: 0.5, insects: 0.7 },
  mesa: { ...FIELDS, wind: 0.8, birds: 0.2, insects: 0.4, piece: 'moor' },
  dunes: { ...FIELDS, wind: 0.9, birds: 0, piece: 'moor' },
  volcano: { ...FIELDS, wind: 0.9, birds: 0, piece: 'moor' },
  glacier: { ...FIELDS, wind: 1, birds: 0, insects: 0, piece: 'moor' },
  icefield: { ...FIELDS, wind: 1, birds: 0, insects: 0, piece: 'moor' },
  clouds: { ...FIELDS, wind: 0.8, birds: 0.4, insects: 0, piece: 'water' },
  reef: { wind: 0, birds: 0, insects: 0, water: 1, bells: 0, piece: 'water' },
  moon: { wind: 0, birds: 0, insects: 0, water: 0, bells: 0, piece: 'moor' },
};

export interface AmbienceScene {
  region: RegionId;
  ambiance: Ambiance;
  /** Speed of the rider, m/s. */
  speed: number;
  /** The legs turn (else the freewheel is heard). */
  pedalling: boolean;
  /** The ride is on screen and running. */
  playing: boolean;
}

/** Quiet before the first piece, then between two: silence is most of it. */
const FIRST_PIECE_S = 14;
const REST_S: readonly [number, number] = [130, 230];
/** Web Audio is given what happens in the next moments only. */
const TICK_MS = 500;

/**
 * The sound of the place, always there and never loud: wind that swells with the gusts seen in
 * the grass, birds by day, crickets in the warm, the tyres on the road; and now and then,
 * after long silences, a few bars of piano. All synthesised, no files. Best-effort like
 * `GameAudio`: no audio, no sound.
 */
export class Ambience {
  private ctx?: AudioContext;
  private master?: GainNode;
  private hall?: AudioNode;
  private beds?: { wind: Bed; water: Bed; insects: Bed; tyres: Bed; wheel: Bed };
  private scene?: AmbienceScene;
  private timer?: ReturnType<typeof setInterval>;
  private nextBird = 0;
  private nextBell = 0;
  private nextPiece = 0;
  private silent = false;
  private kind: Soundscape = 'all';

  constructor(private readonly random: () => number = Math.random) {}

  set muted(muted: boolean) {
    this.silent = muted;
    this.level();
  }

  set soundscape(kind: Soundscape) {
    const music = this.kind === 'all';
    this.kind = kind;
    this.level();
    // Asked for again: a piece soon, so that the choice is heard.
    if (kind === 'all' && !music && this.ctx) this.nextPiece = this.ctx.currentTime + 2;
  }

  /** The ride as it is now; called often, cheap. */
  update(scene: AmbienceScene): void {
    this.scene = scene;
    if (scene.playing && !this.timer && this.kind !== 'off' && !this.silent) this.open();
    this.level();
  }

  /** A gust goes by, `seconds` long: the wind is heard as it is seen. */
  gust(seconds: number): void {
    const { ctx, beds, scene } = this;
    if (!ctx || !beds || !scene) return;
    const now = ctx.currentTime;
    const { gain } = beds.wind.gain;
    const calm = windOf(scene);
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(calm * 2.6, now, 1.1);
    gain.setTargetAtTime(calm, now + seconds, 1.8);
    beds.wind.filter.frequency.setTargetAtTime(760, now, 1.1);
    beds.wind.filter.frequency.setTargetAtTime(420, now + seconds, 1.8);
    beds.wind.until = now + seconds + 4;
  }

  dispose(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    void this.ctx?.close();
    this.ctx = this.master = this.hall = this.beds = undefined;
  }

  private level(): void {
    const { ctx, master, scene } = this;
    if (!ctx || !master) return;
    const on = !this.silent && this.kind !== 'off' && !!scene?.playing;
    master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, on ? 1.5 : 0.25);
  }

  /** Opens the sound card and makes the long sounds ahead of the ride (see `GameAudio`). */
  prepare(): void {
    if (!this.ctx && !this.silent && this.kind !== 'off') this.open();
  }

  private open(): void {
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      this.master = master;
      this.hall = hall(ctx, master, this.random);
      const hiss = noise(ctx, 4, this.random);
      this.beds = {
        wind: bed(ctx, master, hiss, 'bandpass', 420, 0.6),
        water: bed(ctx, master, hiss, 'bandpass', 900, 0.4),
        insects: bed(ctx, master, cicadas(ctx, this.random), 'bandpass', 4600, 1.2),
        tyres: bed(ctx, master, hiss, 'lowpass', 260, 0.3),
        wheel: bed(ctx, master, ticks(ctx), 'highpass', 1800, 0.5),
      };
      const now = ctx.currentTime;
      this.nextPiece = now + FIRST_PIECE_S;
      this.nextBird = now + 1;
      this.nextBell = now + 3;
      this.timer = setInterval(() => this.tick(), TICK_MS);
      void ctx.resume().catch(() => undefined);
    } catch {
      this.dispose();
    }
  }

  private tick(): void {
    const { ctx, beds, scene } = this;
    if (!ctx || !beds || !scene || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const voice = VOICES[scene.region];
    const night = scene.ambiance === 'dusk';
    const grey = scene.ambiance === 'overcast';
    if (now > beds.wind.until) beds.wind.gain.gain.setTargetAtTime(windOf(scene), now, 2);
    beds.water.gain.gain.setTargetAtTime(voice.water * 0.04, now, 3);
    beds.insects.gain.gain.setTargetAtTime(
      (night ? Math.max(voice.insects, voice.birds * 0.5) : grey ? 0 : voice.insects) * 0.026,
      now,
      3,
    );
    const pace = Math.min(scene.speed / 12, 1.4);
    beds.tyres.gain.gain.setTargetAtTime(voice.birds + voice.wind > 0 ? pace * 0.1 : 0, now, 0.4);
    beds.tyres.filter.frequency.setTargetAtTime(180 + pace * 260, now, 0.4);
    const coasting = !scene.pedalling && scene.speed > 2;
    beds.wheel.gain.gain.setTargetAtTime(coasting ? 0.06 : 0, now, 0.12);
    beds.wheel.source.playbackRate.setTargetAtTime(Math.max(scene.speed / 8, 0.2), now, 0.3);
    if (!scene.playing || this.silent || this.kind === 'off') return;
    if (now > this.nextBird) {
      const birds = voice.birds * (night ? 0.2 : grey ? 0.5 : 1);
      if (birds > 0) this.bird(ctx, now, birds);
      this.nextBird = now + (1.2 + this.random() * 5) / Math.max(birds, 0.15);
    }
    if (now > this.nextBell) {
      if (voice.bells > 0) this.herd(ctx, now, voice.bells);
      this.nextBell = now + 2 + this.random() * 6;
    }
    if (this.kind === 'all' && now > this.nextPiece) {
      this.nextPiece = now + this.play(ctx, now + 0.2, voice.piece) + between(REST_S, this.random);
    }
  }

  /** A call: a few quick notes that glide, each kind its own turn, from somewhere around. */
  private bird(ctx: AudioContext, now: number, loud: number): void {
    const { random } = this;
    const out = this.somewhere(ctx, 0.9);
    const kind = Math.floor(random() * 4);
    const base = [3300, 2500, 4300, 1900][kind] * (0.9 + random() * 0.25);
    const count = [4, 2, 7, 3][kind] + Math.floor(random() * 3);
    const pace = [0.13, 0.32, 0.075, 0.24][kind];
    for (let i = 0; i < count; i++) {
      const t = now + i * pace * (0.9 + random() * 0.2);
      const f = base * (kind === 1 ? (i % 2 ? 0.8 : 1) : 1 + 0.16 * Math.sin(i * 2.1 + kind));
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * [1.28, 0.9, 0.82, 1.12][kind], t + pace * 0.7);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.036 * loud * (0.5 + random() * 0.5), t + pace * 0.2);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + pace * 0.85);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + pace);
    }
  }

  private herd(ctx: AudioContext, now: number, loud: number): void {
    const out = this.somewhere(ctx, 1);
    for (let i = 0; i < 3; i++) {
      const t = now + this.random() * 1.6;
      const f = 620 + Math.floor(this.random() * 4) * 95;
      [1, 2.71, 4.2].forEach((k, n) =>
        ring(ctx, out, f * k, t, 0.7 / (n + 1), (0.022 * loud) / (n + 1)),
      );
    }
  }

  /** Plays a piece on a soft piano, a little uneven as hands are; returns how long it lasts. */
  private play(ctx: AudioContext, start: number, id: PieceId): number {
    const piece = PIECES[id];
    const out = ctx.createGain();
    out.gain.value = 0.42;
    out.connect(this.master!);
    out.connect(this.hall!);
    for (const [beat, pitch, length, loud] of piece.notes) {
      const t = start + beat * piece.beat + this.random() * 0.022;
      strike(ctx, out, pitch, t, length * piece.beat, loud * (0.9 + this.random() * 0.2));
    }
    return lengthOf(piece);
  }

  /** A place left or right, near or far (more hall, less of the sound itself). */
  private somewhere(ctx: AudioContext, wet: number): AudioNode {
    const pan = ctx.createStereoPanner();
    pan.pan.value = this.random() * 1.7 - 0.85;
    const send = ctx.createGain();
    send.gain.value = wet;
    pan.connect(this.master!);
    pan.connect(send).connect(this.hall!);
    return pan;
  }
}

interface Bed {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  /** A gust is moving it until then (context time). */
  until: number;
}

const windOf = (scene: AmbienceScene): number =>
  VOICES[scene.region].wind * (0.055 + Math.min(scene.speed, 16) * 0.0034);

const between = ([from, to]: readonly [number, number], random: () => number): number =>
  from + (to - from) * random();

/** A sound that never stops, shaped by a filter, silent to begin with. */
function bed(
  ctx: AudioContext,
  out: AudioNode,
  buffer: AudioBuffer,
  type: BiquadFilterType,
  frequency: number,
  q: number,
): Bed {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  source.connect(filter).connect(gain).connect(out);
  source.start();
  return { source, filter, gain, until: 0 };
}

function fill(
  ctx: AudioContext,
  seconds: number,
  value: (t: number, i: number) => number,
  channels = 1,
): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(channels, length, ctx.sampleRate);
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) data[i] = value(i / ctx.sampleRate, i);
  }
  return buffer;
}

/** Noise that loops without a click: its end is folded into its beginning. */
function noise(ctx: AudioContext, seconds: number, random: () => number): AudioBuffer {
  const buffer = fill(ctx, seconds, () => random() * 2 - 1);
  const data = buffer.getChannelData(0);
  const fade = Math.floor(data.length * 0.05);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    data[i] = data[i] * Math.sqrt(k) + data[data.length - fade + i] * Math.sqrt(1 - k);
  }
  return buffer;
}

/** Insects: a hiss that pulses quickly, in waves. */
const cicadas = (ctx: AudioContext, random: () => number): AudioBuffer =>
  fill(ctx, 6, (t) => {
    const pulse = Math.max(Math.sin(t * Math.PI * 2 * 26), 0) ** 2;
    const wave = 0.35 + 0.65 * Math.sin((t / 6) * Math.PI * 2 * 2) ** 2;
    return (random() * 2 - 1) * pulse * wave;
  });

/** A freewheel: one second of ticks, played faster as the wheel turns faster. */
const ticks = (ctx: AudioContext): AudioBuffer =>
  fill(ctx, 1, (t) => {
    const since = (t * 22) % 1;
    return Math.sin(since * 260) * Math.exp(-since * 34);
  });

/** The room the piano and the far birds sound in: a long soft tail. */
function hall(ctx: AudioContext, out: AudioNode, random: () => number): AudioNode {
  const tail = ctx.createConvolver();
  tail.buffer = fill(ctx, 3.4, (t) => (random() * 2 - 1) * (1 - t / 3.4) ** 3.2, 2);
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 2600;
  const level = ctx.createGain();
  level.gain.value = 0.32;
  tail.connect(soft).connect(level).connect(out);
  return tail;
}

function ring(
  ctx: AudioContext,
  out: AudioNode,
  frequency: number,
  at: number,
  length: number,
  loud: number,
  type: OscillatorType = 'sine',
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.linearRampToValueAtTime(loud, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + length + 0.05);
}

/** One note of a felt piano: a few partials, the high ones gone first, strings a hair apart. */
function strike(
  ctx: AudioContext,
  out: AudioNode,
  pitch: number,
  at: number,
  held: number,
  loud: number,
): void {
  const f = 440 * 2 ** ((pitch - 69) / 12);
  const long = Math.min(held + 1.6, 5.5) * (pitch < 55 ? 1.25 : 1);
  [1, 2.001, 3.004, 4.01].forEach((k, n) => {
    const much = [0.2, 0.075, 0.032, 0.012][n] * loud * (0.6 + 0.4 * loud);
    ring(ctx, out, f * k, at, long / (1 + n * 0.8), much);
  });
  ring(ctx, out, f * 1.0016, at, long, 0.09 * loud);
}
