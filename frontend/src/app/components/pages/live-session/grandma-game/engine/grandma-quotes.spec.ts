import { describe, expect, it } from 'vitest';
import en from '../../../../../../../public/i18n/game/en.json';
import fr from '../../../../../../../public/i18n/game/fr.json';
import { QUOTE_POOL_SIZES, QuoteBag, QuoteMemory, QuotePool, quoteKeys } from './grandma-quotes';

const locale = (lang: string): Record<string, string> =>
  (lang === 'en' ? en : fr).GRANDMA_GAME as Record<string, string>;

describe('grandma quotes', () => {
  it.each(['en', 'fr'])('has every pooled quote translated in %s', (lang) => {
    const keys = locale(lang);
    for (const pool of Object.keys(QUOTE_POOL_SIZES) as QuotePool[]) {
      for (const key of quoteKeys(pool)) expect(keys[key.split('.')[1]], key).toBeTruthy();
      const next = `QUOTE_${pool}_${QUOTE_POOL_SIZES[pool] + 1}`;
      expect(keys[next], `${next} is not counted in QUOTE_POOL_SIZES`).toBeUndefined();
    }
  });

  it('says every line of a pool once before repeating', () => {
    const bag = new QuoteBag(() => 0.42);
    const size = QUOTE_POOL_SIZES.MOVIE;
    const drawn = Array.from({ length: size }, () => bag.draw('MOVIE'));
    expect(new Set(drawn).size).toBe(size);
    expect(bag.draw('MOVIE')).not.toBe(drawn[size - 1]);
  });

  it('carries the bags over to the next ride', () => {
    let stored: ReturnType<QuoteMemory['load']> = {};
    const memory: QuoteMemory = { load: () => stored, save: (b) => (stored = structuredClone(b)) };
    const size = QUOTE_POOL_SIZES.WELCOME;
    const said = new Set<string>();
    // One welcome per ride: a new bag each ride still goes through every line first.
    for (let ride = 0; ride < size; ride++)
      said.add(new QuoteBag(Math.random, memory).draw('WELCOME'));
    expect(said.size).toBe(size);
  });

  it('forgets saved lines that no longer exist', () => {
    const memory: QuoteMemory = { load: () => ({ WELCOME: [999, 2] }), save: () => undefined };
    expect(new QuoteBag(Math.random, memory).draw('WELCOME')).toBe('GRANDMA_GAME.QUOTE_WELCOME_2');
  });

  it('keeps every line short enough for the speech bubble', () => {
    for (const lang of ['en', 'fr']) {
      const keys = locale(lang);
      for (const pool of Object.keys(QUOTE_POOL_SIZES) as QuotePool[])
        for (const key of quoteKeys(pool)) {
          const text = keys[key.split('.')[1]] ?? '';
          expect(text.length, `${lang} ${key}`).toBeLessThanOrEqual(110);
          expect(text, `${lang} ${key}`).not.toMatch(/[{}]/);
        }
    }
  });
});
