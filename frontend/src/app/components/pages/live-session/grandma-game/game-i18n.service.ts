import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { TranslateService, TranslationObject } from '@ngx-translate/core';
import { catchError, EMPTY } from 'rxjs';

/**
 * The game's strings (`GRANDMA_GAME.*`, ~45% of all copy) live in `i18n/game/<lang>.json` so the
 * app's startup translation file stays small. Loaded once, when a ride that can show the game
 * starts, and merged into the current language; the translate pipe then re-renders.
 */
@Injectable({ providedIn: 'root' })
export class GameI18nService {
  private readonly http = inject(HttpClient);
  private readonly translate = inject(TranslateService);
  private readonly loaded = new Set<string>();

  load(): void {
    const lang = this.translate.getCurrentLang() || this.translate.getFallbackLang() || 'en';
    if (this.loaded.has(lang)) return;
    this.loaded.add(lang);
    this.http
      .get<TranslationObject>(`./i18n/game/${lang}.json`)
      .pipe(
        catchError(() => {
          this.loaded.delete(lang); // retry on the next ride
          return EMPTY;
        }),
      )
      .subscribe((strings) => this.translate.setTranslation(lang, strings, true));
  }
}
