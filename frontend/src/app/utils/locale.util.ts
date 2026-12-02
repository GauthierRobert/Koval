/**
 * BCP 47 locale of the active UI language. AppComponent keeps `<html lang>` in sync with
 * ngx-translate, so date/number formatting can follow the user's language without injecting
 * TranslateService into every formatter.
 */
export function uiLocale(): string {
  const lang = typeof document !== 'undefined' ? document.documentElement.lang : '';
  return lang?.startsWith('fr') ? 'fr-FR' : 'en-US';
}
