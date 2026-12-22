import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { errorInterceptor, pageShowsNotFound, SILENT_ERRORS } from './error.interceptor';
import { ErrorToastService } from '../services/error-toast.service';
import { TranslateService } from '@ngx-translate/core';

const NOT_FOUND = 'This item was not found. It may have been deleted.';

describe('errorInterceptor', () => {
  const show = vi.fn();
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    show.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: ErrorToastService, useValue: { show } },
        // Translations not loaded: instant() echoes the key, so the English fallback is used.
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  async function fail(status: number, body: string | object | null = null, context?: HttpContext) {
    const result = firstValueFrom(http.get('/api/x', { context }));
    backend.expectOne('/api/x').flush(body, { status, statusText: 'err' });
    await expect(result).rejects.toMatchObject({ status });
  }

  it('shows the backend ErrorResponse message when present', async () => {
    await fail(400, { message: 'FTP must be positive', status: 400 });
    expect(show).toHaveBeenCalledWith('FTP must be positive', 'warning');
  });

  it('falls back to a status-specific message for known statuses', async () => {
    await fail(404);
    expect(show).toHaveBeenCalledWith(NOT_FOUND, 'warning');
  });

  it('never shows the technical message of a 404', async () => {
    await fail(404, { message: 'Training not found: 66f1', status: 404 });
    expect(show).toHaveBeenCalledWith(NOT_FOUND, 'warning');
  });

  it('leaves a 404 to the page that shows it, but still reports other failures', async () => {
    await fail(404, null, pageShowsNotFound());
    expect(show).not.toHaveBeenCalled();
    await fail(503, null, pageShowsNotFound());
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('uses error severity for 5xx', async () => {
    await fail(503);
    expect(show).toHaveBeenCalledWith(
      'The service is temporarily unavailable. Please try again later.',
      'error',
    );
  });

  it('uses a generic message carrying the status for unknown codes', async () => {
    await fail(418);
    expect(show).toHaveBeenCalledWith('An unexpected error occurred (418).', 'warning');
  });

  it('reports network failures (status 0) as unreachable server', async () => {
    const result = firstValueFrom(http.get('/api/x'));
    backend.expectOne('/api/x').error(new ProgressEvent('error'), { status: 0 });
    await expect(result).rejects.toMatchObject({ status: 0 });
    expect(show).toHaveBeenCalledWith(
      'Unable to reach the server. Please check your connection.',
      'warning',
    );
  });

  it('ignores a non-object error body and uses the fallback', async () => {
    await fail(500, 'plain text stack trace');
    expect(show).toHaveBeenCalledWith(
      'Something went wrong on the server. Please try again later.',
      'error',
    );
  });

  it('never toasts a 401 (handled by the auth interceptor)', async () => {
    await fail(401, { message: 'expired' });
    expect(show).not.toHaveBeenCalled();
  });

  it('stays silent for requests flagged with SILENT_ERRORS but still rejects', async () => {
    await fail(500, null, new HttpContext().set(SILENT_ERRORS, true));
    expect(show).not.toHaveBeenCalled();
  });

  it('passes successful responses through without toasting', async () => {
    const result = firstValueFrom(http.get('/api/x'));
    backend.expectOne('/api/x').flush({ ok: true });
    await expect(result).resolves.toEqual({ ok: true });
    expect(show).not.toHaveBeenCalled();
  });
});

describe('errorInterceptor without TranslateService', () => {
  // The translation loader requests i18n files through HttpClient, i.e. through this interceptor:
  // the interceptor must not need TranslateService to be constructible (NG0200 cycle otherwise).
  it('still falls back to English when TranslateService cannot be resolved', async () => {
    const show = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: ErrorToastService, useValue: { show } },
      ],
    });
    const http = TestBed.inject(HttpClient);
    const backend = TestBed.inject(HttpTestingController);

    const result = firstValueFrom(http.get('/api/x'));
    backend.expectOne('/api/x').flush(null, { status: 404, statusText: 'err' });
    await expect(result).rejects.toMatchObject({ status: 404 });
    expect(show).toHaveBeenCalledWith(NOT_FOUND, 'warning');
    backend.verify();
  });
});
