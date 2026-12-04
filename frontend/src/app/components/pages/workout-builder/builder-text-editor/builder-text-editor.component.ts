import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, map } from 'rxjs';
import { BuilderStateService } from '../builder-state.service';
import {
  blocksToNotation,
  hasDetailsNotationDrops,
  notationToBlocks,
} from '../model/builder-notation';

const SYNTAX: { code: string; key: string }[] = [
  { code: '10min 85%', key: 'STEADY' },
  { code: '10min W60% · 10min C50%', key: 'WARM_COOL' },
  { code: '10min 60>90%', key: 'RAMP' },
  { code: '5x(3min 115% - 3min 50%)', key: 'REPEAT' },
  { code: '2min P', key: 'PAUSE' },
  { code: '400m 80% · 1h 70%@90', key: 'UNITS' },
];

/** The workout as text. Typing rebuilds the blocks; editing blocks rewrites the text. */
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
  /** What the user is typing; null when the text follows the blocks. */
  private draft$ = new BehaviorSubject<string | null>(null);
  private error$ = new BehaviorSubject<string | null>(null);

  readonly syntax = SYNTAX;

  readonly vm$ = combineLatest([this.state.blocks$, this.draft$, this.error$]).pipe(
    map(([blocks, draft, error]) => ({
      text: draft ?? blocksToNotation(blocks),
      error,
      dropsDetails: draft === null && hasDetailsNotationDrops(blocks),
    })),
  );

  onInput(text: string): void {
    this.draft$.next(text);
    if (!text.trim()) {
      this.error$.next(null);
      this.state.replace([], 'text');
      return;
    }
    try {
      const blocks = notationToBlocks(text);
      this.error$.next(null);
      this.state.replace(blocks, 'text');
    } catch (e) {
      this.error$.next(e instanceof Error ? e.message : String(e));
    }
  }

  /** Leaving the field shows the blocks' own notation again (the last valid text). */
  onBlur(): void {
    if (this.error$.value) return;
    this.draft$.next(null);
  }
}
