import { describe, expect, it } from 'vitest';
import { GameNarrator } from './game-narrator';
import { QUOTE_POOL_SIZES, QuoteBag, QuotePool } from './grandma-quotes';
import {
  Moment,
  NOWHERE,
  PLACES,
  Place,
  SITUATION_LINES,
  Situation,
  placesOf,
  situationsOf,
  suits,
} from './quote-situations';
import { REGION_IDS } from '../maps/world/world-regions';
import type { RegionId } from '../maps/world/world-types';
import en from '../../../../../../../public/i18n/game/en.json';
import fr from '../../../../../../../public/i18n/game/fr.json';

describe('lines for a given moment', () => {
  it('only names lines that exist, once per situation', () => {
    for (const [situation, pools] of Object.entries(SITUATION_LINES))
      for (const [pool, lines] of Object.entries(pools)) {
        const size = QUOTE_POOL_SIZES[pool as QuotePool];
        expect(size, `${situation} ${pool}`).toBeGreaterThan(0);
        expect(new Set(lines).size, `${situation} ${pool}`).toBe(lines.length);
        for (const n of lines) {
          expect(Number.isInteger(n) && n >= 1 && n <= size, `${situation} ${pool} ${n}`).toBe(
            true,
          );
        }
      }
  });

  it('says a line about the climb on a climb only', () => {
    const key = 'GRANDMA_GAME.QUOTE_MOVIE_31';
    expect(situationsOf(key)).toEqual(['climb']);
    expect(suits(key, NOWHERE)).toBe(false);
    expect(suits(key, { ...NOWHERE, climb: true })).toBe(true);
    // A line that needs two things needs both.
    const both = 'GRANDMA_GAME.QUOTE_TOGETHER_109';
    expect(situationsOf(both)).toEqual(['flat', 'sun']);
    expect(suits(both, { ...NOWHERE, flat: true })).toBe(false);
    expect(suits(both, { ...NOWHERE, flat: true, sun: true })).toBe(true);
    expect(suits('GRANDMA_GAME.QUOTE_TOGETHER_1', NOWHERE)).toBe(true);
  });

  it('keeps a line that does not suit for another day, without losing any', () => {
    const bag = new QuoteBag(() => 0.5);
    const flat = (k: string) => suits(k, NOWHERE);
    const said = new Set<string>();
    // On the flat, in the dry: every line of the pool that suits comes, and no other.
    const plain = QUOTE_POOL_SIZES.MOVIE - movieLinesTied();
    for (let i = 0; i < plain; i++) said.add(bag.draw('MOVIE', flat));
    expect(said.size).toBe(plain);
    for (const key of said) expect(situationsOf(key)).toEqual([]);
    // Then the road climbs: the climb lines kept in the bag come out.
    const next = bag.draw('MOVIE', (k) => suits(k, { ...NOWHERE, climb: true }));
    expect(situationsOf(next)).toEqual(['climb']);
    // And when nothing left suits, the pool starts over rather than say the wrong thing.
    const onFlat = new QuoteBag(() => 0.5);
    for (let i = 0; i < plain + 5; i++)
      expect(situationsOf(onFlat.draw('MOVIE', flat))).toEqual([]);
  });

  it('draws only what is asked for, or nothing', () => {
    const bag = new QuoteBag(() => 0.5);
    const attack = (k: string) => situationsOf(k).includes('attack');
    const lines = SITUATION_LINES.attack.COMEDY!.length;
    const said = new Set<string>();
    for (let i = 0; i < lines; i++) said.add(bag.drawOnly('COMEDY', attack)!);
    expect(said.size).toBe(lines);
    expect(bag.drawOnly('COMEDY', attack)).toBeNull();
  });

  function movieLinesTied(): number {
    const tied = new Set<number>();
    for (const pools of Object.values(SITUATION_LINES)) pools.MOVIE?.forEach((n) => tied.add(n));
    return tied.size;
  }
});

describe('what grandma says, where', () => {
  /** Every line she says in an hour of riding beside her on such a road. */
  function hour(gradient: number, around: Partial<Moment> = {}): string[] {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = new GameNarrator(random);
    const lines: string[] = [];
    let last = '';
    for (let t = 0; t < 3600 * 6; t += 0.5) {
      n.update(t, 'together', gradient, false, around);
      if (n.quoteKey && n.quoteKey !== last) lines.push(n.quoteKey);
      last = n.quoteKey;
    }
    return lines;
  }

  it('never speaks of a climb, the rain or the cobbles on a dry flat road', () => {
    const lines = hour(0);
    expect(lines.length).toBeGreaterThan(900);
    const out = lines.filter((k) => situationsOf(k).some((s) => s !== 'flat' && s !== 'beside'));
    expect(out).toEqual([]);
  });

  it('has its climb, rain and cobble lines when the road gives them', () => {
    const lines = hour(0.06, { rain: true, cobbles: true });
    const said = new Set(lines.flatMap((k) => situationsOf(k)));
    expect(said.has('climb')).toBe(true);
    expect(said.has('rain')).toBe(true);
    expect(said.has('cobbles')).toBe(true);
    expect(said.has('descent')).toBe(false);
    expect(said.has('sun')).toBe(false);
  });

  it('mixes film lines about attacking into her taunts while she is up the road', () => {
    const n = new GameNarrator(() => 0.3);
    const lines = new Set<string>();
    for (let t = 0; t < 2400; t += 0.5) {
      n.update(t, 'together', 0, true);
      if (n.quoteKey) lines.add(n.quoteKey);
    }
    const cult = [...lines].filter((k) => !k.includes('QUOTE_ATTACK_'));
    expect(cult.length).toBeGreaterThan(10);
    for (const key of cult) expect(situationsOf(key)).toContain('attack');
    expect([...lines].some((k) => k.includes('QUOTE_ATTACK_'))).toBe(true);
  });
});

describe('what grandma says, in which country', () => {
  const PLACE_NAMES = Object.keys(PLACES) as Place[];
  const isPlace = (s: Situation): s is Place => (PLACE_NAMES as Situation[]).includes(s);
  const key = (pool: QuotePool, n: number) => `GRANDMA_GAME.QUOTE_${pool}_${n}`;

  /** Every line she says in six hours in `region`, on a road and in a mood that change. */
  function ride(region: RegionId, around: Partial<Moment> = {}): Set<string> {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = new GameNarrator(random);
    const said = new Set<string>();
    const moods = ['together', 'waiting', 'encouraging', 'boosting'] as const;
    for (let t = 0; t < 3600 * 6; t += 0.5) {
      const part = Math.floor(t / 600);
      const gradient = [0, 0.06, -0.06][part % 3];
      n.update(t, moods[part % 4], gradient, false, { ...placesOf(region), ...around });
      if (n.quoteKey) said.add(n.quoteKey);
    }
    return said;
  }

  it('names real regions only, each once', () => {
    for (const place of PLACE_NAMES) {
      expect(PLACES[place].length, place).toBeGreaterThan(0);
      expect(new Set(PLACES[place]).size, place).toBe(PLACES[place].length);
      for (const region of PLACES[place]) expect(REGION_IDS, place).toContain(region);
    }
    // Under the sea and on the Moon there is no open sky, hence no weather and no birds.
    expect(placesOf('reef').sky).toBe(false);
    expect(placesOf('moon').sky).toBe(false);
    expect(Object.values(placesOf('moon')).some(Boolean)).toBe(false);
    expect(placesOf('polder')).toMatchObject({ polder: true, windmill: true, sea: false });
  });

  // Some 30,000 lines drawn: more than the default five seconds on a busy machine.
  it(
    'keeps every line about a kind of country for the regions that have it',
    { timeout: 20_000 },
    () => {
      for (const region of REGION_IDS) {
        const places = placesOf(region);
        const said = ride(region, { sun: places.sky, wind: places.sky });
        expect(said.size, region).toBeGreaterThan(300);
        const wrong = [...said].filter((k) =>
          situationsOf(k).some((s) => isPlace(s) && !places[s]),
        );
        expect(wrong, region).toEqual([]);
      }
    },
  );

  it('does not take the polder, the Alps or the sea along to another region', () => {
    const polder = key('TOGETHER', 70);
    const tulips = key('TOGETHER', 74);
    const alps = key('TOGETHER', 78);
    const seagulls = key('TOGETHER', 115);
    const at = (region: RegionId) => ({ ...NOWHERE, ...placesOf(region), flat: true });
    expect(suits(polder, at('polder'))).toBe(true);
    expect(suits(polder, at('riviera'))).toBe(false);
    expect(suits(tulips, at('polder'))).toBe(true);
    expect(suits(tulips, at('mesa'))).toBe(false);
    expect(suits(alps, at('alpine'))).toBe(true);
    expect(suits(alps, at('glacier'))).toBe(false);
    expect(suits(seagulls, at('riviera'))).toBe(true);
    expect(suits(seagulls, at('flanders'))).toBe(false);
    expect(suits(seagulls, at('reef'))).toBe(false);
  });

  it('says nothing of the sky, the weather or the animals on the Moon and under the sea', () => {
    for (const region of ['moon', 'reef'] as const) {
      const said = ride(region);
      const tied = new Set([...said].flatMap((k) => situationsOf(k)));
      for (const s of ['sky', 'rain', 'wind', 'sun', 'green', 'cows', 'ducks', 'farm'] as const)
        expect(tied.has(s), `${region} ${s}`).toBe(false);
    }
  });

  it('has its own lines where the country gives them', () => {
    const tied = (region: RegionId) => new Set([...ride(region)].flatMap((k) => situationsOf(k)));
    expect(tied('polder').has('polder')).toBe(true);
    expect(tied('polder').has('windmill')).toBe(true);
    expect(tied('riviera').has('sea')).toBe(true);
    expect(tied('alpine').has('alps')).toBe(true);
    expect(suits(key('TOGETHER', 84), { ...NOWHERE, ...placesOf('dunes') })).toBe(true);
    expect(suits(key('TOGETHER', 84), { ...NOWHERE, ...placesOf('riviera') })).toBe(false);
  });

  it('follows the country in what she says outside her chatter too', () => {
    // A line of an event, of an attack or of the welcome is drawn for the place as well.
    const outside: [QuotePool, number, RegionId, RegionId][] = [
      ['EVENT_TRACTOR', 4, 'polder', 'mesa'],
      ['EVENT_BALLOON', 8, 'toscana', 'moon'],
      ['EVENT_CAT', 8, 'ardennes', 'moon'],
      ['WELCOME', 7, 'flanders', 'reef'],
      ['ATTACK', 17, 'nord', 'moon'],
    ];
    for (const [pool, line, home, away] of outside) {
      const drawn = (region: RegionId) => {
        const n = new GameNarrator(() => 0.5);
        n.around = placesOf(region);
        const said = new Set<string>();
        for (let i = 0; i < QUOTE_POOL_SIZES[pool] * 3; i++) {
          n.sayFrom(pool, i * 100, 5);
          said.add(n.quoteKey);
        }
        return said;
      };
      expect(drawn(home).has(key(pool, line)), `${pool} ${home}`).toBe(true);
      expect(drawn(away).has(key(pool, line)), `${pool} ${away}`).toBe(false);
      expect(drawn(away).size, `${pool} ${away}`).toBeGreaterThan(3);
    }
  });

  it('ties what she says outside her chatter to the surroundings only', () => {
    // Those pools are drawn knowing the country and the weather, not the gradient or the race.
    const chatter = new Set<string>([
      ...['TOGETHER', 'ENCOURAGING', 'WAITING', 'BOOSTING', 'CLIMB', 'DESCENT', 'ROAST'],
      ...['MOVIE', 'REFERENCE', 'COMEDY'],
    ]);
    const surroundings = new Set<Situation>([...PLACE_NAMES, 'rain', 'wind', 'sun', 'cobbles']);
    for (const [situation, pools] of Object.entries(SITUATION_LINES))
      for (const pool of Object.keys(pools))
        if (!chatter.has(pool))
          expect(surroundings.has(situation as Situation), `${situation} ${pool}`).toBe(true);
  });

  it('has tagged every line that names a thing of one kind of country', () => {
    // The words that can only be about what is around; a memory or a saying is listed apart.
    const words: [RegExp, Situation[]][] = [
      [/polder|canal|\bdyke|\bdigue/i, ['polder']],
      [/tulip/i, ['polder']],
      [/windmill|\bmoulins?\b(?! à)/i, ['windmill']],
      [/seagull|mouette/i, ['sea']],
      [/\bAlps\b|\bAlpes\b/, ['alps']],
      [/swallows|hirondelles|sparrow|moineau|butterfl|papillon/i, ['green']],
      [/\bcows?\b|\bvaches?\b/i, ['cows']],
      [/\bducks\b|\bles canards\b/i, ['ducks', 'polder']],
      [/\bclouds?\b|\bnuages?\b|\bbreeze\b|\bbrise\b/i, ['sky']],
    ];
    // Her garden, her family, a costume, and the events that bring the animal themselves.
    const elsewhere =
      /^QUOTE_(EVENT_(SEAGULL|COWS|MARMOTS)_\d+|TOGETHER_(87|122|174)|REFERENCE_(33|126))$/;
    const texts: Record<string, string>[] = [en.GRANDMA_GAME, fr.GRANDMA_GAME];
    for (const lines of texts)
      for (const [name, text] of Object.entries(lines)) {
        if (!name.startsWith('QUOTE_') || elsewhere.test(name)) continue;
        for (const [word, places] of words) {
          if (!word.test(text)) continue;
          const tied = situationsOf(`GRANDMA_GAME.${name}`);
          expect(
            places.some((p) => tied.includes(p)),
            `${name}: ${text}`,
          ).toBe(true);
        }
      }
  });

  it('keeps a word for the last stretch of the workout', () => {
    const n = new GameNarrator(() => 0.5);
    const lines = SITUATION_LINES.finish.REFERENCE!;
    const said = new Set<string>();
    for (let i = 0; i < lines.length; i++) {
      n.sayOf('finish', 'REFERENCE', i * 100, 6);
      said.add(n.quoteKey);
    }
    expect([...said].sort()).toEqual(lines.map((l) => key('REFERENCE', l)).sort());
    // All said: she says nothing rather than something else.
    const before = n.quoteKey;
    n.sayOf('finish', 'REFERENCE', 5000, 6);
    expect(n.quoteKey).toBe(before);
    // And her chatter leaves them for the finish.
    for (const k of ride('polder')) expect(situationsOf(k)).not.toContain('finish');
  });
});
