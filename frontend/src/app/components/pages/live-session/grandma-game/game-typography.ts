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
