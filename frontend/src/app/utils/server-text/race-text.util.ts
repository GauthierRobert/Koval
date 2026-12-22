import type { TranslateService } from '@ngx-translate/core';
import { translationOf } from './server-phrase';

/**
 * Text of a race briefing the backend writes from a fixed list: the packing list and the names of
 * the key segments ("Steep climb"). The key is the text itself, "Spare tube + CO2" →
 * `RACE_TEXT.SPARE_TUBE_CO2`; a text we do not know stays as it is.
 */
export function raceText(text: string, translate: TranslateService | null): string {
  const key = text
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return translationOf(translate, `RACE_TEXT.${key}`) ?? text;
}
