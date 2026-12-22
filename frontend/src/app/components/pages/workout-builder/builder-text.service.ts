import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { catchError, debounceTime, map, switchMap } from 'rxjs/operators';
import { NotationParseResponse } from '../../../models/notation.model';
import { NotationService } from '../../../services/notation.service';
import { BuilderStateService } from './builder-state.service';
import { normalizeParsedBlocks } from './model/builder-notation';

/** Where the typed text stands. `mistake` and `offline` are not in the blocks. */
export type TextStatus =
  | { kind: 'synced' }
  | { kind: 'checking' }
  | { kind: 'offline' }
  | { kind: 'mistake'; message: string };

export interface TypedText {
  /** What the user is typing; null when the text follows the blocks. */
  draft: string | null;
  status: TextStatus;
}

/** What a typed text resolved to: null = empty text, undefined = the server could not be reached. */
interface ParseOutcome {
  text: string;
  result: NotationParseResponse | null | undefined;
}

const SYNCED: TypedText = { draft: null, status: { kind: 'synced' } };

/**
 * The workout being typed as text, read by the backend parser (debounced). Lives as long as the
 * page, not the editor: a text that could not be read is still there after looking at the blocks.
 */
@Injectable()
export class BuilderTextService {
  private readonly state = inject(BuilderStateService);
  private readonly notation = inject(NotationService);
  private readonly typed$ = new Subject<string>();
  private readonly typedSubject = new BehaviorSubject<TypedText>(SYNCED);
  readonly text$ = this.typedSubject.asObservable();

  /** Text that is not in the blocks (yet). */
  readonly unread$ = this.typedSubject.pipe(map(unreadOf));

  constructor() {
    this.typed$
      .pipe(
        debounceTime(300),
        switchMap((text) =>
          !text.trim()
            ? of<ParseOutcome>({ text, result: null })
            : this.notation.parse(text, this.state.meta.sportType).pipe(
                map((result): ParseOutcome => ({ text, result })),
                catchError(() => of<ParseOutcome>({ text, result: undefined })),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((outcome) => this.apply(outcome));
  }

  get unread(): string | null {
    return unreadOf(this.typedSubject.value);
  }

  type(draft: string): void {
    this.typedSubject.next({ draft, status: { kind: 'checking' } });
    this.typed$.next(draft);
  }

  /** Read the same text again (the connection may be back). */
  retry(): void {
    const { draft } = this.typedSubject.value;
    if (draft !== null) this.type(draft);
  }

  /** Done typing: show the blocks' own notation again, unless the text is not in them. */
  settle(): void {
    if (this.unread === null) this.drop();
  }

  /** Forget the typed text: the blocks are the workout. */
  drop(): void {
    this.typedSubject.next(SYNCED);
  }

  private apply({ text, result }: ParseOutcome): void {
    if (this.typedSubject.value.draft !== text) return; // a newer text is on its way
    if (result === undefined) return this.settleAs(text, { kind: 'offline' });
    if (result?.error) {
      return this.settleAs(text, { kind: 'mistake', message: result.error.message });
    }
    this.settleAs(text, { kind: 'synced' });
    this.state.replace(result ? normalizeParsedBlocks(result.blocks) : [], 'text');
  }

  private settleAs(draft: string, status: TextStatus): void {
    this.typedSubject.next({ draft, status });
  }
}

function unreadOf({ draft, status }: TypedText): string | null {
  return status.kind === 'synced' ? null : draft;
}
