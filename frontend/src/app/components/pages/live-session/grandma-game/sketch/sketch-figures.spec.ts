import { describe, expect, it } from 'vitest';
import { bubbleTop, signFontCap, twoLines } from './sketch-figures';

describe('twoLines', () => {
  it('cuts a long name at the space nearest its middle', () => {
    expect(twoLines('Côte de la Roche-aux-Faucons')).toEqual(['Côte de la', 'Roche-aux-Faucons']);
    expect(twoLines('Muro di Sormano')).toEqual(['Muro di', 'Sormano']);
  });

  it('leaves a name without a space whole', () => {
    expect(twoLines('Koppenberg')).toEqual(['Koppenberg']);
  });
});

describe('signFontCap', () => {
  it('keeps a signpost readable on a phone and modest on a large screen', () => {
    expect(signFontCap(320)).toBe(15);
    expect(signFontCap(1366)).toBe(20);
    expect(signFontCap(1920)).toBe(22);
    expect(signFontCap(3840)).toBe(22);
  });
});

describe('bubbleTop', () => {
  it('puts the bubble above its speaker', () => {
    expect(bubbleTop(300, 60, 0)).toBe(222);
    expect(bubbleTop(300, 60, 124)).toBe(222);
  });

  it('keeps it on the screen and under what the cards cover', () => {
    expect(bubbleTop(40, 60, 0)).toBe(8);
    // Grandma far ahead on a phone on its side: her words come down rather than hide.
    expect(bubbleTop(132, 69, 96)).toBe(102);
  });
});
