import type { TranslateService } from '@ngx-translate/core';

/**
 * A sentence the backend writes in English, and the key of our own version of it. Named groups of
 * the pattern become the parameters of the translation: `(?<app>\w+) is not connected`.
 */
export type ServerPhrase = readonly [pattern: RegExp, key: string];

/** The translation of `key`, or null when there is none (or translations are not loaded yet). */
export function translationOf(
  translate: TranslateService | null | undefined,
  key: string,
  params?: Record<string, unknown>,
): string | null {
  const text: unknown = translate?.instant(key, params);
  return typeof text === 'string' && text !== key ? text : null;
}

/** Our version of an English sentence of the backend, or null when it is not one we know. */
export function translatePhrase(
  text: string,
  phrases: readonly ServerPhrase[],
  namespace: string,
  translate: TranslateService | null | undefined,
): string | null {
  for (const [pattern, key] of phrases) {
    const match = pattern.exec(text);
    if (match) return translationOf(translate, `${namespace}.${key}`, { ...match.groups });
  }
  return null;
}
