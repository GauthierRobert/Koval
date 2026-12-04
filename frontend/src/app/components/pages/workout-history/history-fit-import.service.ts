import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, from, Observable, throwError } from 'rxjs';
import { catchError, finalize, switchMap } from 'rxjs/operators';
import { HistoryService, SavedSession } from '../../../services/history.service';
import { parseFitToSession } from './workout-history-fit-parser';

/** How long an import problem stays on screen. */
const ERROR_MS = 6000;

/**
 * FIT upload of the history page: parses the file in the browser, saves the session and its
 * file, and reports duplicates or unreadable files inline. Provided by the page.
 */
@Injectable()
export class HistoryFitImportService {
  private readonly history = inject(HistoryService);

  private readonly importingSubject = new BehaviorSubject(false);
  readonly importing$ = this.importingSubject.asObservable();
  private readonly errorSubject = new BehaviorSubject<string | null>(null);
  /** Translation key of the last import problem, cleared after a few seconds. */
  readonly errorKey$ = this.errorSubject.asObservable();
  private errorTimer?: ReturnType<typeof setTimeout>;

  /** Emits the saved session; errors are reported through {@link errorKey$}. */
  import(file: File): Observable<SavedSession> {
    this.importingSubject.next(true);
    this.showError(null);
    return from(this.parse(file)).pipe(
      switchMap(({ buffer, parsed }) =>
        this.history.saveSession(parsed.summary, buffer, parsed.completedAt),
      ),
      catchError((err) => {
        if (err?.error?.code === 'SESSION_DUPLICATE') {
          this.showError('WORKOUT_HISTORY.IMPORT_DUPLICATE');
        } else if (err instanceof FitParseError) {
          console.error('Failed to import FIT file', err.cause);
          this.showError('WORKOUT_HISTORY.IMPORT_ERROR');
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

  private showError(key: string | null): void {
    clearTimeout(this.errorTimer);
    this.errorSubject.next(key);
    if (key) this.errorTimer = setTimeout(() => this.errorSubject.next(null), ERROR_MS);
  }
}

class FitParseError extends Error {
  constructor(override readonly cause: unknown) {
    super('Unreadable FIT file');
  }
}
