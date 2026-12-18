import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { TranslateService, TranslationObject } from '@ngx-translate/core';
import { SILENT_ERRORS } from '../../../../interceptors/error.interceptor';
import { frenchSpacing } from './game-typography';

/** A failed download is tried again this long after, ms, then twice as long each time. */
const RETRY_MS = 8000;
const RETRY_MAX_MS = 60_000;
/** Every string of the game sits under this key. */
const GAME_NAMESPACE = 'GRANDMA_GAME';

/**
 * The game's strings (`GRANDMA_GAME.*`, ~45% of all copy) live in `i18n/game/<lang>.json` so the
 * app's startup translation file stays small. Loaded once, when a ride that can show the game
 * starts, and merged into the current language.
 *
 * `ready` says when they are there. The game draws words on a canvas (the arch, grandma's
 * bubble) and keeps them: shown before its strings arrive, it would show their keys. So the
 * game and its route picker wait for `ready`.
 */
@Injectable({ providedIn: 'root' })
export class GameI18nService {
  private readonly http = inject(HttpClient);
  private readonly translate = inject(TranslateService);
  /** The game's strings by language, as merged. */
  private readonly strings = new Map<string, TranslationObject>();
  private readonly loading = new Set<string>();
  /** Languages whose download failed, with how many times in a row. */
  private readonly failures = new Map<string, number>();
  /** Set while a failed download waits for its next try. */
  private retry?: ReturnType<typeof setTimeout>;
  private wanted = false;
  private readonly isReady = signal(false);
  /** The game's strings are there in the language shown. */
  readonly ready = this.isReady.asReadonly();

  constructor() {
    // Another language picked while the ride page is open: its strings are fetched too.
    this.translate.onLangChange.subscribe(() => {
      this.isReady.set(this.strings.has(this.lang));
      if (this.wanted) this.load();
    });
    // The app's own file of a language replaces its whole table when it lands (a reload
    // straight into a ride can bring it after the game's): the game's strings go back in.
    this.translate.onTranslationChange.subscribe(({ lang, translations }) => {
      const strings = this.strings.get(lang);
      if (strings && !(GAME_NAMESPACE in translations)) this.merge(lang, strings);
    });
  }

  /** Asks for the game's strings. Safe to call again and again: it only fetches when needed. */
  load(): void {
    this.wanted = true;
    const lang = this.lang;
    if (this.strings.has(lang)) return this.isReady.set(true);
    // A failed download comes back by itself: a paused ride has no tick to ask again.
    if (this.loading.has(lang) || (this.failures.has(lang) && this.retry !== undefined)) return;
    this.loading.add(lang);
    // The first failure is told to the rider; the retries that follow stay quiet.
    const context = new HttpContext().set(SILENT_ERRORS, this.failures.has(lang));
    this.http.get<TranslationObject>(`./i18n/game/${lang}.json`, { context }).subscribe({
      next: (fetched) => {
        this.loading.delete(lang);
        this.failures.delete(lang);
        const strings = lang === 'fr' ? frenchSpacing(fetched) : fetched;
        this.strings.set(lang, strings);
        this.merge(lang, strings);
        if (lang === this.lang) this.isReady.set(true);
      },
      error: () => {
        this.loading.delete(lang);
        const failures = (this.failures.get(lang) ?? 0) + 1;
        this.failures.set(lang, failures);
        clearTimeout(this.retry);
        this.retry = setTimeout(
          () => {
            this.retry = undefined;
            this.load();
          },
          Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** (failures - 1)),
        );
      },
    });
  }

  private merge(lang: string, strings: TranslationObject): void {
    this.translate.setTranslation(lang, strings, true);
  }

  private get lang(): string {
    return this.translate.getCurrentLang() || this.translate.getFallbackLang() || 'en';
  }
}
