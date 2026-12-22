import { TestBed } from '@angular/core/testing';
import { NavigationError } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { ErrorToastService } from '../services/error-toast.service';
import { isCodeNotDownloaded, reportPageNotLoaded } from './page-not-loaded.util';

describe('page not loaded', () => {
  it('recognises a failed download in every browser', () => {
    for (const message of [
      'Failed to fetch dynamically imported module: https://koval.app/chunk-A.js',
      'error loading dynamically imported module: https://koval.app/chunk-A.js',
      'Importing a module script failed.',
    ]) {
      expect(isCodeNotDownloaded(new TypeError(message))).toBe(true);
    }
    expect(isCodeNotDownloaded(new Error('Cannot match any routes'))).toBe(false);
  });

  it('offers to reload, and leaves other navigation errors alone', () => {
    const showWithAction = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ErrorToastService, useValue: { showWithAction, dismissMessage: vi.fn() } },
      ],
    });
    const report = (error: Error): void =>
      TestBed.runInInjectionContext(() =>
        reportPageNotLoaded(new NavigationError(1, '/goals', error)),
      );
    report(new Error('Cannot match any routes'));
    expect(showWithAction).not.toHaveBeenCalled();
    report(new TypeError('Importing a module script failed.'));
    expect(showWithAction).toHaveBeenCalledTimes(1);
  });
});
