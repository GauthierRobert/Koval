import { describe, expect, it } from 'vitest';
import { bubbleDodge, bubbleTop, signFontCap, twoLines } from './sketch-figures';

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

describe('bubbleDodge', () => {
  const bubble = { left: 400, top: 200, right: 780, bottom: 260 };

  it('stays put when no plate is under her words', () => {
    expect(bubbleDodge(bubble, [], 1366)).toBe(0);
    expect(bubbleDodge(bubble, [{ left: 800, top: 210, right: 900, bottom: 240 }], 1366)).toBe(0);
    expect(bubbleDodge(bubble, [{ left: 600, top: 270, right: 700, bottom: 300 }], 1366)).toBe(0);
  });

  it('steps aside the shorter way, a gap clear of the plate', () => {
    const right = { left: 700, top: 210, right: 860, bottom: 240 };
    expect(bubbleDodge(bubble, [right], 1366)).toBe(-88);
    const left = { left: 330, top: 210, right: 450, bottom: 240 };
    expect(bubbleDodge(bubble, [left], 1366)).toBe(58);
  });

  it('keeps the way it leans while both fit, and never leaves the screen', () => {
    const middle = { left: 560, top: 210, right: 640, bottom: 240 };
    expect(bubbleDodge(bubble, [middle], 1366)).toBe(-228);
    expect(bubbleDodge(bubble, [middle], 1366, 40)).toBe(248);
    // A phone: no room on either side, her words stay where they are.
    const phone = { left: 8, top: 200, right: 232, bottom: 270 };
    expect(bubbleDodge(phone, [{ left: 120, top: 210, right: 300, bottom: 240 }], 320)).toBe(0);
  });
});
