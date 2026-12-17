import { describe, expect, it } from 'vitest';
import { decimalIn, frenchSpacing, frenchSpacingOf, percentIn } from './game-typography';

const NBSP = '\u00a0';

describe('frenchSpacingOf', () => {
  it('keeps punctuation with the word before it', () => {
    expect(frenchSpacingOf('Mamie attaque !')).toBe(`Mamie attaque${NBSP}!`);
    expect(frenchSpacingOf('Cible : 200 W ; prêt ?')).toBe(
      `Cible${NBSP}: 200 W${NBSP}; prêt${NBSP}?`,
    );
    expect(frenchSpacingOf('à 12,6 %, jusqu’à 20 %')).toBe(`à 12,6${NBSP}%, jusqu’à 20${NBSP}%`);
  });

  it('keeps quotation marks with what they quote', () => {
    expect(frenchSpacingOf('Elle dit « calme-toi » et rit.')).toBe(
      `Elle dit «${NBSP}calme-toi${NBSP}» et rit.`,
    );
  });

  it('leaves placeholders and plain sentences alone', () => {
    expect(frenchSpacingOf('{{name}} : {{length}}')).toBe(`{{name}}${NBSP}: {{length}}`);
    expect(frenchSpacingOf('Roulez 30 minutes')).toBe('Roulez 30 minutes');
  });
});

describe('frenchSpacing', () => {
  it('goes through a whole translation file', () => {
    const out = frenchSpacing({ GAME: { A: 'Sprint !', B: 'Plat' }, C: 'Prêt ?' });
    expect(out).toEqual({ GAME: { A: `Sprint${NBSP}!`, B: 'Plat' }, C: `Prêt${NBSP}?` });
  });
});

describe('numbers the reader’s way', () => {
  it('writes decimals with a point in English and a comma in French', () => {
    expect(decimalIn('en', 12.64)).toBe('12.6');
    expect(decimalIn('fr', 12.64)).toBe('12,6');
    expect(decimalIn('fr', 9)).toBe('9');
    expect(decimalIn('en', 1.25, 2)).toBe('1.25');
  });

  it('writes percentages with the French space, unbreakable', () => {
    expect(percentIn('en', 12.6, 1)).toBe('12.6%');
    expect(percentIn('fr', 12.6, 1)).toBe(`12,6${NBSP}%`);
    expect(percentIn('fr', 19.6)).toBe(`20${NBSP}%`);
  });

  it('falls back on plain digits for a language it does not know', () => {
    expect(decimalIn('not a language', 3.14)).toBe('3.1');
  });
});
