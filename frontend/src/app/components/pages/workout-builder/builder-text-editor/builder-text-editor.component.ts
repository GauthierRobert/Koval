import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, map, of, Subject } from 'rxjs';
import { catchError, debounceTime, switchMap, withLatestFrom } from 'rxjs/operators';
import { BuilderStateService } from '../builder-state.service';
import { NotationService } from '../../../../services/notation.service';
import { NotationParseResponse } from '../../../../models/notation.model';
import {
  blocksToNotation,
  hasDetailsNotationDrops,
  normalizeParsedBlocks,
} from '../model/builder-notation';

const SYNTAX: { code: string; key: string }[] = [
  { code: '10min 85%', key: 'STEADY' },
  { code: '10min W60% · 10min C50%', key: 'WARM_COOL' },
  { code: '10min 60>90%', key: 'RAMP' },
  { code: '5x(3min 115% - 3min 50%)', key: 'REPEAT' },
  { code: '3x(10min 95%) r3min', key: 'REST' },
  { code: '2min P', key: 'PAUSE' },
  { code: '60min Z2 · 20min 250W', key: 'ZONE' },
  { code: '20min 4:30/km · 100m 1:45/100m', key: 'PACE' },
  { code: '8x(50m DRILL +fins /1:10)', key: 'SWIM' },
  { code: '2min T2', key: 'BRICK' },
  { code: '20min 95% "Seuil" {seated}', key: 'LABEL' },
  { code: '400m 80% · 1h 70%@90', key: 'UNITS' },
];

/** What a typed text resolved to: null = empty text, undefined = the server could not be reached. */
interface ParseOutcome {
  text: string;
  result: NotationParseResponse | null | undefined;
}

/**
 * The workout as text. Typing rebuilds the blocks (read by the backend parser, debounced);
 * editing blocks rewrites the text.
 */
@Component({
  selector: 'app-builder-text-editor',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe],
  templateUrl: './builder-text-editor.component.html',
  styleUrl: './builder-text-editor.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderTextEditorComponent {
  private state = inject(BuilderStateService);
  private notation = inject(NotationService);
  private translate = inject(TranslateService);
  /** What the user is typing; null when the text follows the blocks. */
  private draft$ = new BehaviorSubject<string | null>(null);
  private error$ = new BehaviorSubject<string | null>(null);
  private checking$ = new BehaviorSubject(false);
  private typed$ = new Subject<string>();

  readonly syntax = SYNTAX;

  readonly vm$ = combineLatest([this.state.blocks$, this.draft$, this.error$, this.checking$]).pipe(
    map(([blocks, draft, error, checking]) => ({
      text: draft ?? blocksToNotation(blocks),
      error,
      checking,
      dropsDetails: draft === null && hasDetailsNotationDrops(blocks),
    })),
  );

  constructor() {
    this.typed$
      .pipe(
        debounceTime(300),
        withLatestFrom(this.state.meta$),
        switchMap(([text, meta]) =>
          !text.trim()
            ? of<ParseOutcome>({ text, result: null })
            : this.notation.parse(text, meta.sportType).pipe(
                map((result): ParseOutcome => ({ text, result })),
                catchError(() => of<ParseOutcome>({ text, result: undefined })),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((outcome) => this.apply(outcome));
  }

  onInput(text: string): void {
    this.draft$.next(text);
    this.checking$.next(true);
    this.typed$.next(text);
  }

  /** Leaving the field shows the blocks' own notation again (the last valid text). */
  onBlur(): void {
    if (this.error$.value || this.checking$.value) return;
    this.draft$.next(null);
  }

  private apply({ text, result }: ParseOutcome): void {
    if (this.draft$.value !== text) return; // a newer text is on its way
    this.checking$.next(false);
    if (result === null) {
      this.error$.next(null);
      this.state.replace([], 'text');
    } else if (result === undefined) {
      this.error$.next(this.translate.instant('WORKOUT_BUILDER.TEXT_UNAVAILABLE'));
    } else if (result.error) {
      this.error$.next(result.error.message);
    } else {
      this.error$.next(null);
      this.state.replace(normalizeParsedBlocks(result.blocks), 'text');
    }
  }
}
