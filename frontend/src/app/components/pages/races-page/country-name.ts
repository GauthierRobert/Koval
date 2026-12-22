import { uiLocale } from '../../../utils/locale.util';

/** Catalog spellings that differ from the names the browser knows. */
const ALIASES: Record<string, string> = { 'czech republic': 'CZ', turkey: 'TR', usa: 'US' };

let codes: Map<string, string> | null = null;

/** ISO region code by lower-case English country name, built once from the browser's own list. */
function codeByName(): Map<string, string> {
  if (codes) return codes;
  codes = new Map(Object.entries(ALIASES));
  const english = new Intl.DisplayNames(['en'], { type: 'region' });
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const a of letters) {
    for (const b of letters) {
      const code = a + b;
      const name = english.of(code);
      if (name && name !== code) codes.set(name.toLowerCase(), code);
    }
  }
  return codes;
}

/**
 * A catalog country in the user's language: races store English names ("Belgium"). A name the
 * browser does not know is shown as it was typed.
 */
export function countryName(country: string, locale = uiLocale()): string {
  if (locale.startsWith('en')) return country;
  const code = codeByName().get(country.trim().toLowerCase());
  return (code && new Intl.DisplayNames([locale], { type: 'region' }).of(code)) || country;
}

/** "Hoorn, Pays-Bas"; the country is left out when the place already says it. */
export function placeName(location?: string, country?: string, locale = uiLocale()): string {
  const repeated = !!location && !!country && location.includes(country);
  return [location, country && !repeated ? countryName(country, locale) : '']
    .filter(Boolean)
    .join(', ');
}
