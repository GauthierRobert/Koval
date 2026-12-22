import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, from, Observable, throwError } from 'rxjs';
import { catchError, finalize, switchMap, tap } from 'rxjs/operators';
import { TranslateService } from '@ngx-translate/core';
import { HistoryService, SavedSession } from '../../../services/history.service';
import { failureMessage } from '../../../utils/failure-message.util';
import { parseFitToSession } from './workout-history-fit-parser';

/**
 * FIT upload of the history page: parses the file in the browser, saves the session and its
 * file, and says inline what went wrong, until the next try. Provided by the page.
 */
@Injectable()
export class HistoryFitImportService {
  private readonly history = inject(HistoryService);
  private readonly translate = inject(TranslateService);

  private readonly importingSubject = new BehaviorSubject(false);
  readonly importing$ = this.importingSubject.asObservable();
  private readonly errorSubject = new BehaviorSubject<string | null>(null);
  /** What went wrong with the last import, in words. */
  readonly error$ = this.errorSubject.asObservable();

  dismissError(): void {
    this.errorSubject.next(null);
  }

  /** Emits the saved session; errors are reported through {@link error$}. */
  import(file: File): Observable<SavedSession> {
    this.importingSubject.next(true);
    this.dismissError();
    return from(this.parse(file)).pipe(
      switchMap(({ buffer, parsed }) =>
        this.history.saveSession(parsed.summary, buffer, parsed.completedAt),
      ),
      tap((saved) => {
        if (saved.detailsMissing) this.showError('WORKOUT_HISTORY.IMPORT_NO_DETAILS');
      }),
      catchError((err) => {
        if (err instanceof FitParseError) {
          console.error('Failed to import FIT file', err.cause);
          this.showError('WORKOUT_HISTORY.IMPORT_ERROR');
        } else if (err?.error?.code === 'SESSION_DUPLICATE') {
          this.showError('WORKOUT_HISTORY.IMPORT_DUPLICATE');
        } else {
          this.showError('WORKOUT_HISTORY.IMPORT_FAILED', {
            reason: failureMessage(err, this.translate),
          });
        }
        return throwError(() => err);
      }),
      finalize(() => this.importingSubject.next(false)),
    );
  }

  private async parse(file: File) {
    try {
      const buffer = await file.arrayBuffer();
      return { buffer, parsed: await parseFitToSession(file.name, buffer) };
    } catch (cause) {
      throw new FitParseError(cause);
    }
  }

  private showError(key: string, params?: Record<string, string>): void {
    this.errorSubject.next(this.translate.instant(key, params));
  }
}

class FitParseError extends Error {
  constructor(override readonly cause: unknown) {
    super('Unreadable FIT file');
  }
}
