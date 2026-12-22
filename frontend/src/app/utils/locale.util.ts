/**
 * BCP 47 locale of the active UI language. AppComponent keeps `<html lang>` in sync with
 * ngx-translate, so date/number formatting can follow the user's language without injecting
 * TranslateService into every formatter.
 */
export function uiLocale(): string {
  const lang = typeof document !== 'undefined' ? document.documentElement.lang : '';
  return lang?.startsWith('fr') ? 'fr-FR' : 'en-US';
}

export const SUPPORTED_LANGS = ['en', 'fr'] as const;

/** Language to start with: saved choice, then browser language, then English. */
export function initialLang(): string {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem('lang');
  } catch {
    /* storage unavailable */
  }
  const browser = typeof navigator !== 'undefined' ? navigator.language?.split('-')[0] : undefined;
  const supported = SUPPORTED_LANGS as readonly string[];
  if (saved && supported.includes(saved)) return saved;
  if (browser && supported.includes(browser)) return browser;
  return 'en';
}

/**
 * Changes the UI language. Angular's LOCALE_ID (date and number pipes) is fixed at start-up, so
 * the page reloads: otherwise English dates would stay in French copy.
 */
export function switchLanguage(lang: string): void {
  try {
    localStorage.setItem('lang', lang);
  } catch {
    /* storage unavailable */
  }
  window.location.reload();
}

/** Angular LOCALE_ID for a UI language (drives the date/number/currency pipes). */
export function angularLocaleFor(lang: string): string {
  return lang === 'fr' ? 'fr' : 'en-US';
}

/** Terms of service page for the active UI language (French is a translation; English prevails). */
export function cguUrl(): string {
  return uiLocale() === 'fr-FR' ? '/assets/cgu.fr.html' : '/assets/cgu.html';
}

/** Privacy policy page for the active UI language. */
export function privacyUrl(): string {
  return uiLocale() === 'fr-FR' ? '/assets/privacy.fr.html' : '/assets/privacy.html';
}
