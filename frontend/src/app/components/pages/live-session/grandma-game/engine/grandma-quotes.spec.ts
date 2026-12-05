import { describe, expect, it } from 'vitest';
import en from '../../../../../../../public/i18n/en.json';
import fr from '../../../../../../../public/i18n/fr.json';
import { QUOTE_POOL_SIZES, QuoteBag, QuotePool, quoteKeys } from './grandma-quotes';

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
});
