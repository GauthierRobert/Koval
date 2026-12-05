import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  Output,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, map } from 'rxjs';
import { WorkoutBlock } from '../../../../models/training.model';
import { BuilderStateService } from '../builder-state.service';
import { BuilderUnitsService } from '../builder-units.service';
import { formatClock, parseClock, roundSeconds } from '../model/builder-metrics';

import { IconComponent } from '../../../shared/icon/icon.component';

type RestMode = 'NONE' | 'ACTIVE' | 'PASSIVE';

/** Edits a repeat: rounds, optional rest between rounds, and its name. */
@Component({
  selector: 'app-builder-repeat-inspector',
  standalone: true,
  imports: [IconComponent, AsyncPipe, TranslatePipe],
  templateUrl: './builder-repeat-inspector.component.html',
  styleUrl: '../builder-inspector/builder-inspector.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderRepeatInspectorComponent {
  private state = inject(BuilderStateService);
  private units = inject(BuilderUnitsService);
  private index$ = new BehaviorSubject(0);

  @Input({ required: true }) set index(value: number) {
    this.index$.next(value);
  }
  @Output() closed = new EventEmitter<void>();

  readonly restModes: RestMode[] = ['NONE', 'ACTIVE', 'PASSIVE'];

  readonly vm$ = combineLatest([this.index$, this.state.blocks$, this.units.units$]).pipe(
    map(([index, blocks, units]) => {
      const set = blocks[index];
      if (!set?.elements) return null;
      const reps = set.repetitions ?? 1;
      const round = roundSeconds(set, units.secondsOf);
      const rest = set.restDurationSeconds ?? 0;
      const restIntensity = set.restIntensity ?? 0;
      const mode: RestMode = rest <= 0 ? 'NONE' : restIntensity > 0 ? 'ACTIVE' : 'PASSIVE';
      return {
        index,
        reps,
        steps: set.elements.length,
        round: formatClock(round),
        total: formatClock(reps * round + Math.max(0, reps - 1) * rest),
        name: /^\d+x( Set)?$/.test(set.label ?? '') ? '' : set.label,
        mode,
        rest: formatClock(rest),
        restIntensity,
      };
    }),
  );

  reps(index: number, delta: number): void {
    this.state.changeReps(index, delta);
  }

  addStep(index: number): void {
    this.state.addStep(index);
  }

  ungroup(index: number): void {
    this.state.ungroup(index);
  }

  setMode(index: number, mode: RestMode): void {
    this.update(index, 'rest-mode', (s) => {
      if (mode === 'NONE') return { ...s, restDurationSeconds: 0, restIntensity: 0 };
      const duration = (s.restDurationSeconds ?? 0) > 0 ? s.restDurationSeconds : 60;
      return { ...s, restDurationSeconds: duration, restIntensity: mode === 'ACTIVE' ? 50 : 0 };
    });
  }

  setRest(index: number, raw: string): void {
    const seconds = parseClock(raw);
    if (seconds == null || seconds <= 0) return;
    this.update(index, 'rest', (s) => ({ ...s, restDurationSeconds: seconds }));
  }

  setRestIntensity(index: number, raw: string): void {
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n <= 0) return;
    this.update(index, 'rest-intensity', (s) => ({ ...s, restIntensity: Math.min(n, 150) }));
  }

  setName(index: number, raw: string): void {
    const name = raw.trim();
    this.update(index, 'label', (s) => ({ ...s, label: name || `${s.repetitions ?? 1}x Set` }));
  }

  private update(index: number, field: string, fn: (s: WorkoutBlock) => WorkoutBlock): void {
    this.state.select({ index, child: -1 });
    this.state.updateSelected(fn, field);
  }
}
