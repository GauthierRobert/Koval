import { describe, expect, it } from 'vitest';
import { compassPoint, normalizeDeg, parseWindDirection, windEffect } from './wind.util';

describe('wind.util', () => {
  it('maps degrees to the nearest compass point', () => {
    expect(compassPoint(0)).toBe('N');
    expect(compassPoint(359)).toBe('N');
    expect(compassPoint(44)).toBe('NE');
    expect(compassPoint(90)).toBe('E');
    expect(compassPoint(200)).toBe('S');
    expect(compassPoint(270)).toBe('W');
    expect(compassPoint(-45)).toBe('NW');
  });

  it('normalises angles', () => {
    expect(normalizeDeg(370)).toBe(10);
    expect(normalizeDeg(-10)).toBe(350);
  });

  it('parses typed directions and rejects out-of-range values', () => {
    expect(parseWindDirection('270')).toBe(270);
    expect(parseWindDirection(360)).toBe(0);
    expect(parseWindDirection('')).toBeUndefined();
    expect(parseWindDirection(null)).toBeUndefined();
    expect(parseWindDirection(400)).toBeUndefined();
    expect(parseWindDirection(-5)).toBeUndefined();
  });

  it('classifies head, tail and cross wind', () => {
    expect(windEffect(12)).toBe('head');
    expect(windEffect(-8)).toBe('tail');
    expect(windEffect(0.4)).toBe('cross');
  });
});
