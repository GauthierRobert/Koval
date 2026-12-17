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

  it('tries again later after a failure, quietly, not on every tick of the ride', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    service.load();
    const first = http.expectOne('./i18n/game/en.json');
    expect(first.request.context.get(SILENT_ERRORS)).toBe(false);
    first.flush('gone', { status: 503, statusText: 'Unavailable' });
    expect(service.ready()).toBe(false);
    service.load();
    service.load();
    http.expectNone('./i18n/game/en.json');
    vi.advanceTimersByTime(9000);
    service.load();
    const second = http.expectOne('./i18n/game/en.json');
    expect(second.request.context.get(SILENT_ERRORS)).toBe(true);
    second.flush({ GRANDMA_GAME: {} });
    expect(service.ready()).toBe(true);
  });
});
