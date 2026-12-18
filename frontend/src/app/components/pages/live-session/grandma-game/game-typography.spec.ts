import { describe, expect, it } from 'vitest';
import {
  decimalIn,
  distanceIn,
  frenchSpacing,
  frenchSpacingOf,
  numbersWithUnits,
  percentIn,
  signedIn,
} from './game-typography';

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

describe('distanceIn', () => {
  it("writes kilometres from a kilometre up, the reader's way", () => {
    expect(distanceIn('en', 1234)).toBe(`1.2${NBSP}km`);
    expect(distanceIn('fr', 1000)).toBe(`1${NBSP}km`);
    expect(distanceIn('fr', 5640)).toBe(`5,6${NBSP}km`);
    expect(distanceIn('en', 960)).toBe(`1${NBSP}km`);
  });

  it('writes metres below, rounded, and never zero', () => {
    expect(distanceIn('en', 940)).toBe(`950${NBSP}m`);
    expect(distanceIn('en', 520)).toBe(`500${NBSP}m`);
    expect(distanceIn('en', 130)).toBe(`130${NBSP}m`);
    expect(distanceIn('en', 44)).toBe(`40${NBSP}m`);
    expect(distanceIn('en', 3)).toBe(`10${NBSP}m`);
    expect(distanceIn('en', 0)).toBe(`10${NBSP}m`);
  });
});

describe('signedIn', () => {
  it('uses a real minus sign', () => {
    expect(signedIn(-30.4)).toBe('\u221230');
    expect(signedIn(-0.2)).toBe('0');
    expect(signedIn(7.6)).toBe('8');
  });
});

describe('numbersWithUnits', () => {
  it('keeps a figure with the word after it', () => {
    expect(numbersWithUnits('Carrefour de l’Arbre: 2.1 km of cobbles, 5 stars')).toBe(
      `Carrefour de l’Arbre: 2.1${NBSP}km of cobbles, 5${NBSP}stars`,
    );
  });

  it('leaves text without figures alone', () => {
    expect(numbersWithUnits('Cows crossing!')).toBe('Cows crossing!');
  });
});
