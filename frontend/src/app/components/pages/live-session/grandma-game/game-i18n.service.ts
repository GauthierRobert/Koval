import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { TranslateService, TranslationObject } from '@ngx-translate/core';
import { SILENT_ERRORS } from '../../../../interceptors/error.interceptor';
import { frenchSpacing } from './game-typography';

/** A failed download is tried again this long after, ms: not on every tick of the ride. */
const RETRY_MS = 8000;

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
  private readonly merged = new Set<string>();
  private readonly loading = new Set<string>();
  private readonly failedAt = new Map<string, number>();
  private wanted = false;
  private readonly isReady = signal(false);
  /** The game's strings are there in the language shown. */
  readonly ready = this.isReady.asReadonly();

  constructor() {
    // Another language picked while the ride page is open: its strings are fetched too.
    this.translate.onLangChange.subscribe(() => {
      this.isReady.set(this.merged.has(this.lang));
      if (this.wanted) this.load();
    });
  }

  /** Asks for the game's strings. Safe to call again and again: it only fetches when needed. */
  load(): void {
    this.wanted = true;
    const lang = this.lang;
    if (this.merged.has(lang)) return this.isReady.set(true);
    if (this.loading.has(lang)) return;
    const failed = this.failedAt.get(lang);
    if (failed !== undefined && Date.now() - failed < RETRY_MS) return;
    this.loading.add(lang);
    // The first failure is told to the rider; the retries that follow stay quiet.
    const context = new HttpContext().set(SILENT_ERRORS, failed !== undefined);
    this.http.get<TranslationObject>(`./i18n/game/${lang}.json`, { context }).subscribe({
      next: (strings) => {
        this.loading.delete(lang);
        this.failedAt.delete(lang);
        this.translate.setTranslation(lang, lang === 'fr' ? frenchSpacing(strings) : strings, true);
        this.merged.add(lang);
        if (lang === this.lang) this.isReady.set(true);
      },
      error: () => {
        this.loading.delete(lang);
        this.failedAt.set(lang, Date.now());
      },
    });
  }

  private get lang(): string {
    return this.translate.getCurrentLang() || this.translate.getFallbackLang() || 'en';
  }
}
