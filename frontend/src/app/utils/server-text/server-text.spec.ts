import type { TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fr from '../../../../public/i18n/fr.json';
import { notationErrorText } from './notation-error.util';
import { notificationText } from './notification-text.util';
import { raceText } from './race-text.util';
import { parseServerDay } from './server-date.util';

/** Like ngx-translate: the key itself when there is no translation. */
const french = {
  instant: (key: string, params: Record<string, unknown> = {}) => {
    const text = key.split('.').reduce<unknown>((at, k) => (at as never)?.[k], fr);
    if (typeof text !== 'string') return key;
    return text.replace(/{{\s*(\w+)\s*}}/g, (_, name: string) => String(params[name]));
  },
} as unknown as TranslateService;

describe('texts of the backend, in French', () => {
  beforeEach(() => (document.documentElement.lang = 'fr'));
  afterEach(() => (document.documentElement.lang = ''));

  const notify = (title: string, body: string) =>
    notificationText({ type: 'X', title, body, createdAt: '2026-12-20T10:00:00' }, french);

  it('writes notifications, with the dates of the app', () => {
    expect(
      notify(
        'Session Cancelled',
        'Lille Tri — "Track (easy)" (Thu 24 Dec, 18:00) has been cancelled: Snow',
      ),
    ).toMatchObject({
      title: 'Séance annulée',
      body: 'Lille Tri — « Track (easy) » (jeu. 24 déc. · 18:00) est annulée\u00a0: Snow',
    });
    expect(notify('New Training Assigned', 'Zoé assigned you a workout for 2026-12-24').body).toBe(
      'Zoé vous a planifié une séance\u00a0: jeu. 24 déc.',
    );
    expect(notify('Lille Tri — New Session', '"Track" — Thu 24 Dec, 18:00')).toMatchObject({
      title: 'Lille Tri — nouvelle séance',
      body: '"Track" — jeu. 24 déc. · 18:00',
    });
  });

  it('leaves what people wrote as it is', () => {
    const chat = { type: 'CHAT_MESSAGE', title: 'New reply', body: 'You have 1 workout scheduled' };
    expect(notificationText(chat, french)).toEqual(chat);
    expect(notify('Bike night', 'See you there')).toMatchObject({ body: 'See you there' });
  });

  it('explains a mistake in the text of a workout', () => {
    expect(
      notationErrorText(
        "Expected a unit after 10 (min, s, h, km, m) (found '-' at position 4)",
        french,
      ),
    ).toBe('Écrivez une unité après 10\u00a0: min, s, h, km ou m (« - », caractère 4)');
    expect(
      notationErrorText(
        "Expected ')' to close the repeat (found end of text at position 9)",
        french,
      ),
    ).toBe('Fermez la répétition avec « ) » (à la fin du texte)');
    expect(notationErrorText('A new mistake', french)).toBe('Ce texte n’a pas pu être lu.');
  });

  it('names the gear of a race briefing', () => {
    expect(raceText('Spare tube + CO2 + tire levers', french)).toContain('démonte-pneus');
    expect(raceText('My lucky socks', french)).toBe('My lucky socks');
  });

  it('finds the year of a day written without one', () => {
    expect(parseServerDay('29 Dec', new Date(2027, 0, 5))).toEqual(new Date(2026, 11, 29));
    expect(parseServerDay('soon')).toBeNull();
  });
});
