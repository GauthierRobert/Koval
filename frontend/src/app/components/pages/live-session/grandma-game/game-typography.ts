/**
 * How the game writes numbers and punctuation in the rider's language. French sets a space
 * before `: ; ! ? %` and inside « »: it must not break there, or a line of grandma's bubble
 * starts with a lone "!". The translation files keep plain spaces, like the rest of the app;
 * they are made unbreakable here, in one place.
 */
import type { TranslationObject } from '@ngx-translate/core';

const NBSP = '\u00a0';

/** `text` with the spaces French punctuation needs made unbreakable. */
export function frenchSpacingOf(text: string): string {
  return text.replace(/ ([:;!?%»])/g, `${NBSP}$1`).replace(/« /g, `«${NBSP}`);
}

/** Every string of a translation file with French spacing (placeholders are left alone). */
export function frenchSpacing(strings: TranslationObject): TranslationObject {
  const out: TranslationObject = {};
  for (const [key, value] of Object.entries(strings))
    out[key] =
      typeof value === 'string'
        ? frenchSpacingOf(value)
        : value && typeof value === 'object' && !Array.isArray(value)
          ? frenchSpacing(value as TranslationObject)
          : value;
  return out;
}

const formats = new Map<string, Intl.NumberFormat | null>();

/** `value` written the reader's way with at most `digits` decimals: `12.6` or `12,6`. */
export function decimalIn(lang: string, value: number, digits = 1): string {
  const key = `${lang}|${digits}`;
  let format = formats.get(key);
  if (format === undefined) {
    try {
      format = new Intl.NumberFormat(lang, { maximumFractionDigits: digits });
    } catch {
      format = null;
    }
    formats.set(key, format);
  }
  return format ? format.format(value) : String(Math.round(value * 10 ** digits) / 10 ** digits);
}

/** A percentage the reader's way: `12.6%` in English, `12,6 %` in French. */
export function percentIn(lang: string, value: number, digits = 0): string {
  return decimalIn(lang, value, digits) + (lang.startsWith('fr') ? `${NBSP}%` : '%');
}

/**
 * A distance along the road, as a rider reads it: `1.2 km` from a kilometre up, metres
 * below (`300 m`, by fifties; `40 m`, by tens, when it is close). Never `0`: what is ahead
 * is at least ten metres away. The unit stays with its number (no line break between them).
 */
export function distanceIn(lang: string, metres: number): string {
  if (metres >= 950) return `${decimalIn(lang, Math.round(metres / 100) / 10)}${NBSP}km`;
  const step = metres > 200 ? 50 : 10;
  return `${Math.max(10, Math.round(metres / step) * step)}${NBSP}m`;
}

/** A whole number with a real minus sign (`−30`, not `-30`): an altitude, a gap. */
export function signedIn(value: number): string {
  const rounded = Math.round(value);
  return rounded < 0 ? `\u2212${-rounded}` : String(rounded);
}

/**
 * `text` with every number kept on the line of the word that follows it (`2.1 km`,
 * `5 stars`): a toast never ends a line on a figure whose unit starts the next one.
 */
export function numbersWithUnits(text: string): string {
  return text.replace(/(\d) (?=\S)/g, `$1${NBSP}`);
}
