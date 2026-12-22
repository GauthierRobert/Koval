import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, map } from 'rxjs';
import { StrokeType, SwimEquipment, WorkoutBlock } from '../../../../models/training.model';
import { IconComponent } from '../../../shared/icon/icon.component';
import { BuilderStateService } from '../builder-state.service';
import { BuilderUnitsService } from '../builder-units.service';
import { BuilderAmountComponent } from '../builder-amount/builder-amount.component';
import {
  BlockEdit,
  BuilderIntensityComponent,
} from '../builder-intensity/builder-intensity.component';
import { BuilderRepeatInspectorComponent } from '../builder-repeat-inspector/builder-repeat-inspector.component';
import { SwimBlockFieldsComponent } from '../swim-block-fields/swim-block-fields.component';
import {
  DEFAULT_LABEL,
  hasIntensity,
  isAutoLabel,
  Purpose,
  PURPOSES,
  purposeOf,
  withPurpose,
} from '../model/builder-blocks';
import { isSet } from '../../../../models/training.model';

/** Edits the selected block inside its row: every change applies at once and can be undone. */
@Component({
  selector: 'app-builder-inspector',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    TranslatePipe,
    BuilderAmountComponent,
    BuilderIntensityComponent,
    BuilderRepeatInspectorComponent,
    SwimBlockFieldsComponent,
  ],
  templateUrl: './builder-inspector.component.html',
  styleUrl: './builder-inspector.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderInspectorComponent {
  private state = inject(BuilderStateService);
  private units = inject(BuilderUnitsService);

  readonly vm$ = combineLatest([this.state.selection$, this.units.units$, this.state.blocks$]).pipe(
    map(([sel, units]) => {
      if (!sel) return { kind: 'none' as const };
      if (isSet(sel.block)) return { kind: 'repeat' as const, index: sel.path.index };
      const block = sel.block;
      const leg = units.legAt(sel.path.index);
      const purpose = purposeOf(block);
      return {
        kind: 'leaf' as const,
        block,
        leg,
        units,
        purpose,
        customName: isAutoLabel(block.label) ? '' : block.label,
        purposes: PURPOSES.filter((p) => p !== 'TRANSITION' || units.sport === 'BRICK').map(
          (p) => ({
            key: p,
            active: p === purpose,
          }),
        ),
        intensity: hasIntensity(purpose),
        cadence: purpose !== 'REST' && purpose !== 'TRANSITION',
        cadenceKey:
          leg === 'SWIMMING'
            ? 'WORKOUT_BUILDER.STROKE_RATE'
            : leg === 'RUNNING'
              ? 'WORKOUT_BUILDER.CADENCE_RUN'
              : 'WORKOUT_BUILDER.CADENCE_BIKE',
        swim: leg === 'SWIMMING' && purpose !== 'REST' && purpose !== 'TRANSITION',
      };
    }),
  );

  /** Where a top-level block can go; null for a step inside a repeat or a lone block. */
  readonly move$ = combineLatest([this.state.selection$, this.state.blocks$]).pipe(
    map(([sel, blocks]) =>
      !sel || sel.path.child >= 0 || blocks.length < 2
        ? null
        : { first: sel.path.index === 0, last: sel.path.index === blocks.length - 1 },
    ),
  );

  move(by: -1 | 1): void {
    const index = this.state.snapshot.selection?.index;
    if (index != null) this.state.move(index, index + by);
  }

  /** Changes apply as they are made: this only closes the editor. */
  done(): void {
    this.state.select(null);
  }

  apply(edit: BlockEdit): void {
    this.state.updateSelected(() => edit.block, edit.field);
  }

  setPurpose(purpose: Purpose): void {
    this.state.updateSelected((b) => withPurpose(b, purpose), 'purpose');
  }

  setName(purpose: Purpose, raw: string): void {
    const name = raw.trim();
    this.state.updateSelected((b) => ({ ...b, label: name || DEFAULT_LABEL[purpose] }), 'label');
  }

  setCadence(raw: string): void {
    const n = parseInt(raw, 10);
    this.state.updateSelected(
      (b) => ({ ...b, cadenceTarget: Number.isFinite(n) && n > 0 ? Math.min(n, 250) : undefined }),
      'cadence',
    );
  }

  setCue(raw: string): void {
    this.state.updateSelected((b) => ({ ...b, description: raw.trim() || undefined }), 'cue');
  }

  setSwim(patch: Partial<Pick<WorkoutBlock, 'strokeType' | 'equipment' | 'sendOffSeconds'>>): void {
    const clean = {
      ...patch,
      ...('equipment' in patch
        ? { equipment: patch.equipment?.length ? patch.equipment : undefined }
        : {}),
    };
    this.state.updateSelected((b) => ({ ...b, ...clean }), Object.keys(patch)[0]);
  }

  stroke(value: StrokeType | null): void {
    this.setSwim({ strokeType: value ?? undefined });
  }

  equipment(value: SwimEquipment[]): void {
    this.setSwim({ equipment: value });
  }

  sendOff(value: number | null): void {
    this.setSwim({ sendOffSeconds: value ?? undefined });
  }
}
