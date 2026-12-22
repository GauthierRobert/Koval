import { describe, expect, it } from 'vitest';
import { GameSession } from '../engine/game-session';
import { REGION_STARTS } from '../maps/world/world-starts';
import { RideCourse } from '../ride-course';
import { courseMessage } from './ride3d-messages';

describe('courseMessage', () => {
  const session = new GameSession({ node: REGION_STARTS.alpine, road: null }, undefined);
  const course = new RideCourse(() => ({ start: 'START', lang: 'en' })).start(session);
  const sent = JSON.parse(JSON.stringify(courseMessage(course)));

  it('sends enough road until the next stretch, and no more', () => {
    expect(sent.z.length).toBe(sent.heading.length);
    expect((sent.z.length - 1) * 5).toBeGreaterThanOrEqual(6500);
    expect(sent.scenery.every((item: { d: number }) => item.d < course.origin + 6500)).toBe(true);
    expect(JSON.stringify(sent).length).toBeLessThan(400_000);
  });

  it('keeps the road to the centimetre and names its countries', () => {
    expect(Math.abs(sent.z[100] - course.z[100])).toBeLessThan(0.006);
    expect(sent.looks[sent.zones[0].look].key).toMatch(/^alpine/);
  });
});
