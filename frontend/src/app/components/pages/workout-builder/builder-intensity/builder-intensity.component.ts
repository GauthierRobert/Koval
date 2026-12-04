import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { WorkoutBlock } from '../../../../models/training.model';
import { LegSport } from '../../../shared/workout-sheet/workout-sheet.model';
import { BuilderUnits, ZoneOption } from '../builder-units.service';
import { isRamp, targetPct, withIntensity, withShape } from '../model/builder-blocks';

type Field = 'intensityTarget' | 'intensityStart' | 'intensityEnd';

interface TargetView {
  field: Field;
  labelKey: string;
  value: number;
  text: string;
}

export interface BlockEdit {
  block: WorkoutBlock;
  field: string;
}

/** Intensity of one block: constant or ramp, exact % with watts/pace, or a zone in one click. */
@Component({
  selector: 'app-builder-intensity',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './builder-intensity.component.html',
  styleUrl: './builder-intensity.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderIntensityComponent {
  @Output() edit = new EventEmitter<BlockEdit>();

  block!: WorkoutBlock;
  ramp = false;
  targets: TargetView[] = [];
  zones: (ZoneOption & { active: boolean })[] = [];

  @Input({ required: true }) set context(ctx: {
    block: WorkoutBlock;
    leg: LegSport | null;
    units: BuilderUnits;
  }) {
    this.block = ctx.block;
    this.ramp = isRamp(ctx.block);
    const isCycling = ctx.leg === 'CYCLING' || ctx.leg === null;
    const fields: [Field, string][] = this.ramp
      ? [
          ['intensityStart', 'WORKOUT_BUILDER.START'],
          ['intensityEnd', 'WORKOUT_BUILDER.END'],
        ]
      : [
          [
            'intensityTarget',
            isCycling ? 'WORKOUT_BUILDER.PCT_FTP' : 'WORKOUT_BUILDER.PCT_THRESHOLD',
          ],
        ];
    this.targets = fields.map(([field, labelKey]) => {
      const value = ctx.block[field] ?? 0;
      return { field, labelKey, value, text: ctx.units.targetText(value, ctx.leg) };
    });
    const current = targetPct(ctx.block) ?? 0;
    const active = ctx.units.zoneOf(current, ctx.leg);
    this.zones = ctx.units.zones(ctx.leg).map((z) => ({ ...z, active: z === active }));
  }

  setShape(ramp: boolean): void {
    this.edit.emit({ block: withShape(this.block, ramp), field: 'shape' });
  }

  step(t: TargetView, delta: number): void {
    this.emit(t.field, t.value + delta);
  }

  typed(t: TargetView, raw: string): void {
    const n = parseFloat(raw);
    if (Number.isFinite(n) && n > 0) this.emit(t.field, n);
  }

  pickZone(z: ZoneOption): void {
    this.emit(this.ramp ? 'intensityEnd' : 'intensityTarget', z.pick);
  }

  private emit(field: Field, value: number): void {
    this.edit.emit({ block: withIntensity(this.block, field, value), field });
  }
}
