import { SeededRandom } from './seeded-random';

/**
 * Random funny events that break the monotony of a long interval session.
 * Some only add scenery and a quote; others change grandma's power or the road conditions.
 * Fully deterministic for a given seed, and independent of rendering.
 */

export type EventKind =
  | 'cows'
  | 'sheep'
  | 'geese'
  | 'iceCream'
  | 'selfie'
  | 'cat'
  | 'puncture'
  | 'seagull'
  | 'tractor'
  | 'tailwind'
  | 'headwind'
  | 'rain'
  | 'balloon'
  | 'marmots'
  | 'spectators'
  | 'penguins'
  | 'fish'
  | 'elephants'
  | 'camels'
  | 'highlandCows';

type Channel = 'main' | 'weather';

export interface EventContext {
  /** Road gradient under the rider. */
  gradient: number;
  /** Metres the rider leads grandma by. */
  gap: number;
  /** The rider's speed, m/s (unknown: taken as moving). */
  speed?: number;
}

interface EventDef {
  channel: Channel;
  durationS: number;
  weight: number;
  /** Grandma's power multiplier at progress t ∈ [0, 1]. */
  grandmaPower?: (t: number) => number;
  windMs?: number;
  /** Drag multiplier applied to both riders (drafting). */
  dragFactor?: number;
  rollingFactor?: number;
  requires?: (ctx: EventContext) => boolean;
}

export const EVENT_DEFS: Record<EventKind, EventDef> = {
  cows: { channel: 'main', durationS: 10, weight: 3, grandmaPower: () => 0.35 },
  sheep: { channel: 'main', durationS: 10, weight: 2, grandmaPower: () => 0.5 },
  geese: { channel: 'main', durationS: 10, weight: 2, grandmaPower: () => 1.35 },
  iceCream: {
    channel: 'main',
    durationS: 14,
    weight: 2,
    grandmaPower: (t) => (t < 0.45 ? 0.1 : 1.25),
  },
  selfie: { channel: 'main', durationS: 8, weight: 2, grandmaPower: () => 0.6 },
  cat: { channel: 'main', durationS: 8, weight: 2, grandmaPower: () => 0.3 },
  puncture: {
    channel: 'main',
    durationS: 12,
    weight: 1,
    grandmaPower: (t) => (t < 0.7 ? 0 : 1.3),
    requires: (ctx) => ctx.gap < 40,
  },
  seagull: { channel: 'main', durationS: 9, weight: 3, grandmaPower: () => 1.3 },
  tractor: {
    channel: 'main',
    durationS: 18,
    weight: 2,
    dragFactor: 0.55,
    requires: (ctx) => Math.abs(ctx.gradient) < 0.03,
  },
  balloon: { channel: 'main', durationS: 18, weight: 1 },
  marmots: { channel: 'main', durationS: 9, weight: 3 },
  spectators: {
    channel: 'main',
    durationS: 16,
    weight: 3,
    grandmaPower: () => 1.05,
    requires: (ctx) => ctx.gradient > 0.035,
  },
  // The far countries' own traffic: everybody waits for the elephants.
  penguins: { channel: 'main', durationS: 10, weight: 3, grandmaPower: () => 0.5 },
  fish: { channel: 'main', durationS: 10, weight: 3 },
  elephants: { channel: 'main', durationS: 12, weight: 3, grandmaPower: () => 0.3 },
  camels: { channel: 'main', durationS: 10, weight: 3, grandmaPower: () => 0.4 },
  highlandCows: { channel: 'main', durationS: 10, weight: 3, grandmaPower: () => 0.35 },
  tailwind: { channel: 'weather', durationS: 22, weight: 2, windMs: 4 },
  headwind: { channel: 'weather', durationS: 22, weight: 2, windMs: -4.5 },
  rain: { channel: 'weather', durationS: 30, weight: 1, rollingFactor: 1.3 },
};

export interface ActiveEvent {
  id: number;
  kind: EventKind;
  startedAt: number;
  endsAt: number;
}

export interface EventEffects {
  grandmaPowerFactor: number;
  windMs: number;
  dragFactor: number;
  rollingFactor: number;
}

export const NO_EFFECTS: EventEffects = {
  grandmaPowerFactor: 1,
  windMs: 0,
  dragFactor: 1,
  rollingFactor: 1,
};

/**
 * About thirty-five events an hour: something to look at every couple of minutes, without
 * the ride turning into a string of mishaps that drowns what the rider is doing.
 */
const FIRST_EVENT_S = 45;
const GAP_MIN_S = 75;
const GAP_MAX_S = 150;
/**
 * The same event does not come back before this long, times 3 / its weight: ten minutes
 * for the cows, half an hour for a puncture. A country with few events of its own is then
 * a quieter road, not the same two mishaps taking turns.
 */
const REPEAT_AFTER_S = 600;
/** Nothing happens to a rider standing still (m/s): a tractor to draft needs a moving bike. */
const MOVING_MS = 2;

/** Seconds before `kind` may happen again. */
export function repeatAfter(kind: EventKind): number {
  return (REPEAT_AFTER_S * 3) / EVENT_DEFS[kind].weight;
}

export class EventDirector {
  private readonly rng: SeededRandom;
  private active: ActiveEvent[] = [];
  private nextAt: Record<Channel, number>;
  /** When each kind last started. */
  private readonly lastAt = new Map<EventKind, number>();
  private nextId = 1;

  constructor(
    private pool: readonly EventKind[],
    seed: number,
  ) {
    this.rng = new SeededRandom(seed);
    this.nextAt = { main: FIRST_EVENT_S, weather: FIRST_EVENT_S * 3 };
  }

  get activeEvents(): readonly ActiveEvent[] {
    return this.active;
  }

  /** Advance to time `now` (seconds of riding). Returns events that started this call. */
  update(now: number, ctx: EventContext): ActiveEvent[] {
    this.active = this.active.filter((e) => e.endsAt > now);
    const started: ActiveEvent[] = [];
    for (const channel of ['main', 'weather'] as Channel[]) {
      if (now < this.nextAt[channel] || this.busy(channel)) continue;
      if (ctx.speed !== undefined && ctx.speed < MOVING_MS) continue;
      const kind = this.pick(channel, ctx, now);
      if (!kind) {
        // Nothing fits the road right now (e.g. no climb for spectators): retry shortly.
        this.nextAt[channel] = now + 5;
        continue;
      }
      const event = this.start(kind, now);
      started.push(event);
      const spacing = this.rng.range(GAP_MIN_S, GAP_MAX_S) * (channel === 'weather' ? 2.5 : 1);
      this.nextAt[channel] = event.endsAt + spacing;
    }
    return started;
  }

  /** Force an event (used by tests and by fixed map sections). */
  start(kind: EventKind, now: number): ActiveEvent {
    const event = {
      id: this.nextId++,
      kind,
      startedAt: now,
      endsAt: now + EVENT_DEFS[kind].durationS,
    };
    this.active.push(event);
    this.lastAt.set(kind, now);
    return event;
  }

  effects(now: number): EventEffects {
    const fx = { ...NO_EFFECTS };
    for (const event of this.active) {
      const def = EVENT_DEFS[event.kind];
      const t = Math.min(1, Math.max(0, (now - event.startedAt) / def.durationS));
      if (def.grandmaPower) fx.grandmaPowerFactor *= def.grandmaPower(t);
      if (def.windMs) fx.windMs += def.windMs;
      if (def.dragFactor) fx.dragFactor *= def.dragFactor;
      if (def.rollingFactor) fx.rollingFactor *= def.rollingFactor;
    }
    return fx;
  }

  /** Another set of events from now on (the ride entered another region). */
  setPool(pool: readonly EventKind[]): void {
    this.pool = pool;
  }

  reset(now: number): void {
    this.active = [];
    this.nextAt = { main: now + FIRST_EVENT_S, weather: now + FIRST_EVENT_S * 3 };
  }

  private busy(channel: Channel): boolean {
    return this.active.some((e) => EVENT_DEFS[e.kind].channel === channel);
  }

  private pick(channel: Channel, ctx: EventContext, now: number): EventKind | null {
    const candidates = this.pool.filter((kind) => {
      const def = EVENT_DEFS[kind];
      const last = this.lastAt.get(kind);
      const rested = last === undefined || now - last >= repeatAfter(kind);
      return def.channel === channel && rested && (def.requires?.(ctx) ?? true);
    });
    if (candidates.length === 0) return null;
    const total = candidates.reduce((sum, k) => sum + EVENT_DEFS[k].weight, 0);
    let roll = this.rng.next() * total;
    for (const kind of candidates) {
      roll -= EVENT_DEFS[kind].weight;
      if (roll <= 0) return kind;
    }
    return candidates[candidates.length - 1];
  }
}
