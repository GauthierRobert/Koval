import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, map } from 'rxjs';
import { WorkoutBlock } from '../../../../models/training.model';
import { WorkoutNotationError } from '../../../../services/workout-notation-parser';
import {
  computeBlockDuration,
  computeBlockTss,
  formatTotalDuration,
} from '../workout-builder-helpers';
import {
  BUILDER_PRESETS,
  BuilderPreset,
  NOTATION_EXAMPLES,
  notationToBlocks,
  presetNotation,
} from '../builder-presets';

type SportType = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK';

interface ParseState {
  blocks: WorkoutBlock[];
  summary: string | null;
  error: string | null;
}

/**
 * Fast ways to add blocks: one-click presets and a "type it" notation field with a live
 * parse preview. Emits the blocks to append; the builder owns the list.
 */
@Component({
  selector: 'app-builder-quick-add',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './builder-quick-add.component.html',
  styleUrl: './builder-quick-add.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderQuickAddComponent {
  @Input() sportType: SportType = 'CYCLING';
  /** When true the workout is empty, so the examples are offered as starting points. */
  @Input() empty = false;
  @Output() add = new EventEmitter<WorkoutBlock[]>();

  readonly presets = BUILDER_PRESETS;
  readonly examples = NOTATION_EXAMPLES;
  showHelp = false;

  private textSubject = new BehaviorSubject<string>('');
  text$ = this.textSubject.asObservable();
  parse$ = this.text$.pipe(map((text) => this.parse(text)));

  presetNotation(preset: BuilderPreset): string {
    return presetNotation(preset, this.sportType);
  }

  addPreset(preset: BuilderPreset): void {
    this.add.emit(notationToBlocks(this.presetNotation(preset)));
  }

  onText(value: string): void {
    this.textSubject.next(value);
  }

  useExample(notation: string): void {
    this.textSubject.next(notation);
  }

  submit(state: ParseState): void {
    if (!state.blocks.length) return;
    this.add.emit(state.blocks);
    this.textSubject.next('');
  }

  private parse(text: string): ParseState {
    if (!text.trim()) return { blocks: [], summary: null, error: null };
    try {
      const blocks = notationToBlocks(text);
      const duration = formatTotalDuration(computeBlockDuration(blocks));
      const summary = `${duration} · ${computeBlockTss(blocks)} TSS`;
      return { blocks, summary, error: null };
    } catch (e) {
      const error = e instanceof WorkoutNotationError ? e.message : String(e);
      return { blocks: [], summary: null, error };
    }
  }
}
