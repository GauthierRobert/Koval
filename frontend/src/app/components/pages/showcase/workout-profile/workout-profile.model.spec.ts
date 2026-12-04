import { describe, expect, it } from 'vitest';
import { parseNotation, parseNotationToSets } from '../../../../services/workout-notation-parser';
import {
  DEMO_NOTATION,
  cadenceLane,
  setBrackets,
  summarize,
  timeTicks,
  toBars,
  zoneOf,
} from './workout-profile.model';
import {
  describeElement,
  formatShortDuration,
} from '../../../shared/workout-visualization/set-brackets.util';

describe('workout-profile model', () => {
  const blocks = parseNotation(DEMO_NOTATION).blocks;

  it('summarizes the demo session from the real notation parser', () => {
    expect(summarize(DEMO_NOTATION, 280)).toEqual(
      expect.objectContaining({
        durationSeconds: 5580,
        tss: 97,
        intensity: 0.79,
        blockCount: 37,
        setCount: 4,
        // 3×1′ openers + 6×2′ overs + 6×10″ sprints
        aboveFtpSeconds: 180 + 720 + 60,
      }),
    );
  });

  it('maps % of FTP to the seven Coggan zones', () => {
    expect([50, 70, 88, 105, 110, 150, 151].map(zoneOf)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('draws ramps with a clip path, colours bars with the app palette and marks free rides', () => {
    const bars = toBars(blocks);
    expect(bars.every((b) => /^#[0-9a-f]{6}$/.test(b.color))).toBe(true);
    expect(bars[0].clipPath).toBe('polygon(0 40%, 100% 0%, 100% 100%, 0 100%)');
    expect(bars[1].clipPath).toBeNull();
    expect(bars.filter((b) => b.free)).toHaveLength(1);
  });

  it('brackets each top-level set and describes nested ones', () => {
    const brackets = setBrackets(parseNotationToSets(DEMO_NOTATION));
    expect(brackets.map((b) => b.label)).toEqual([
      '3 × (1′ 110%, 1′ 50%)',
      '2 × (3 × (2′ 105%, 1′ 92%), 5′ 55%)',
      '6 × (2′20″ 88%, 10″ 150%)',
    ]);
    expect(brackets.map((b) => b.row)).toEqual([0, 1, 0]);
    // Each bracket takes the colour of its hardest block: the 150% sprints are the reddest.
    expect(new Set(brackets.map((b) => b.color)).size).toBe(3);
    expect(brackets[0].leftPct).toBeCloseTo((900 / 5580) * 100, 5);
  });

  it('only labels cadence segments wide enough to read', () => {
    const labelled = cadenceLane(blocks)
      .filter((s) => s.showLabel)
      .map((s) => s.rpm);
    expect(labelled).toEqual([90, 95]);
  });

  it('formats workout shorthand', () => {
    expect([10, 120, 140].map(formatShortDuration)).toEqual(['10″', '2′', '2′20″']);
    expect(describeElement({ type: 'FREE', label: 'Free', durationSeconds: 360 })).toBe('6′ free');
  });

  it('labels ticks as h:mm', () => {
    expect(timeTicks(blocks, 900).map((t) => t.label)).toEqual([
      '0:00',
      '0:15',
      '0:30',
      '0:45',
      '1:00',
      '1:15',
      '1:30',
    ]);
  });
});
