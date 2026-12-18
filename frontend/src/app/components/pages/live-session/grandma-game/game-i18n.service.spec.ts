import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SILENT_ERRORS } from '../../../../interceptors/error.interceptor';
import { GameI18nService } from './game-i18n.service';

describe('GameI18nService', () => {
  let service: GameI18nService;
  let http: HttpTestingController;
  let translate: TranslateService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideTranslateService()],
    });
    translate = TestBed.inject(TranslateService);
    translate.use('en');
    service = TestBed.inject(GameI18nService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('is ready once the strings of the language shown are merged', () => {
    expect(service.ready()).toBe(false);
    service.load();
    service.load();
    http.expectOne('./i18n/game/en.json').flush({ GRANDMA_GAME: { ARCH_START: 'Start' } });
    expect(service.ready()).toBe(true);
    expect(translate.instant('GRANDMA_GAME.ARCH_START')).toBe('Start');
    service.load();
  });

  it('fetches the other language when it is picked, and is not ready meanwhile', () => {
    service.load();
    http.expectOne('./i18n/game/en.json').flush({ GRANDMA_GAME: { PAUSED: 'Paused' } });
    translate.use('fr');
    expect(service.ready()).toBe(false);
    http.expectOne('./i18n/game/fr.json').flush({ GRANDMA_GAME: { TOAST: 'Sprint !' } });
    expect(service.ready()).toBe(true);
    // French punctuation never starts a line.
    expect(translate.instant('GRANDMA_GAME.TOAST')).toBe('Sprint\u00a0!');
    translate.use('en');
    expect(service.ready()).toBe(true);
  });

  it('tries again by itself after a failure, quietly and less and less often', () => {
    vi.useFakeTimers();
    service.load();
    const first = http.expectOne('./i18n/game/en.json');
    expect(first.request.context.get(SILENT_ERRORS)).toBe(false);
    first.flush('gone', { status: 503, statusText: 'Unavailable' });
    expect(service.ready()).toBe(false);
    // Asking on every tick of the ride changes nothing.
    service.load();
    service.load();
    http.expectNone('./i18n/game/en.json');

    // A paused ride never asks again: the retry comes from the service.
    vi.advanceTimersByTime(8000);
    const second = http.expectOne('./i18n/game/en.json');
    expect(second.request.context.get(SILENT_ERRORS)).toBe(true);
    second.flush('gone', { status: 503, statusText: 'Unavailable' });
    vi.advanceTimersByTime(8000);
    http.expectNone('./i18n/game/en.json');
    vi.advanceTimersByTime(8000);
    http.expectOne('./i18n/game/en.json').flush({ GRANDMA_GAME: {} });
    expect(service.ready()).toBe(true);
    vi.advanceTimersByTime(120_000);
  });

  it('fetches a language that failed earlier as soon as it is picked again', () => {
    vi.useFakeTimers();
    service.load();
    http.expectOne('./i18n/game/en.json').flush('gone', { status: 503, statusText: 'Down' });
    translate.use('fr');
    http.expectOne('./i18n/game/fr.json').flush({ GRANDMA_GAME: {} });
    // The retry of the English file comes due while French is shown: nothing to fetch.
    vi.advanceTimersByTime(8000);
    http.expectNone('./i18n/game/en.json');
    translate.use('en');
    http.expectOne('./i18n/game/en.json').flush({ GRANDMA_GAME: {} });
    expect(service.ready()).toBe(true);
  });

  it("keeps its strings when the app's own file of the language lands after them", () => {
    service.load();
    http.expectOne('./i18n/game/en.json').flush({ GRANDMA_GAME: { ARCH_START: 'Start' } });
    // What the translation loader does when the main file arrives: the table is replaced.
    translate.setTranslation('en', { COMMON: { CANCEL: 'Cancel' } });
    expect(translate.instant('COMMON.CANCEL')).toBe('Cancel');
    expect(translate.instant('GRANDMA_GAME.ARCH_START')).toBe('Start');
  });
});
