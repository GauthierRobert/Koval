import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { WorkoutBlock } from '../../../../models/training.model';
import { LegSport } from '../../../shared/workout-sheet/workout-sheet.model';
import { withAmount } from '../model/builder-blocks';
import { formatClock, formatMeters, parseClock } from '../model/builder-metrics';
import { BlockEdit } from '../builder-intensity/builder-intensity.component';

interface Quick {
  label: string;
  value: number;
  active: boolean;
}

const TIME_PICKS = [30, 60, 180, 300, 600, 1200, 1800, 3600];
const DISTANCE_PICKS: Record<LegSport, number[]> = {
  CYCLING: [],
  RUNNING: [200, 400, 800, 1000, 1600, 3000, 5000],
  SWIMMING: [25, 50, 100, 200, 300, 400, 800],
};

/** How long a block lasts: a time, or a distance for runs and swims. */
@Component({
  selector: 'app-builder-amount',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './builder-amount.component.html',
  styleUrl: './builder-amount.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderAmountComponent {
  @Output() edit = new EventEmitter<BlockEdit>();

  block!: WorkoutBlock;
  byDistance = false;
  canUseDistance = false;
  display = '';
  quick: Quick[] = [];
  steps: { label: string; delta: number }[] = [];
  invalid = false;

  @Input({ required: true }) set context(ctx: { block: WorkoutBlock; leg: LegSport | null }) {
    this.block = ctx.block;
    this.invalid = false;
    const distances = ctx.leg ? DISTANCE_PICKS[ctx.leg] : [];
    this.canUseDistance = distances.length > 0;
    this.byDistance = !!ctx.block.distanceMeters && !ctx.block.durationSeconds;
    if (this.byDistance) {
      const m = ctx.block.distanceMeters ?? 0;
      const unit = ctx.leg === 'SWIMMING' ? 25 : 100;
      this.display = String(m);
      this.steps = [
        { label: `−${unit * 4}`, delta: -unit * 4 },
        { label: `−${unit}`, delta: -unit },
        { label: `+${unit}`, delta: unit },
        { label: `+${unit * 4}`, delta: unit * 4 },
      ];
      this.quick = distances.map((v) => ({ label: formatMeters(v), value: v, active: v === m }));
    } else {
      const s = ctx.block.durationSeconds ?? 0;
      this.display = formatClock(s);
      this.steps = [
        { label: '−1m', delta: -60 },
        { label: '−15s', delta: -15 },
        { label: '+15s', delta: 15 },
        { label: '+1m', delta: 60 },
      ];
      this.quick = TIME_PICKS.map((v) => ({
        label: v < 60 ? `${v}s` : `${v / 60} min`,
        value: v,
        active: v === s,
      }));
    }
  }

  setMode(distance: boolean): void {
    if (distance === this.byDistance) return;
    const amount = distance ? { meters: 400 } : { seconds: 300 };
    this.edit.emit({ block: withAmount(this.block, amount), field: 'amount' });
  }

  step(delta: number): void {
    const current = this.byDistance
      ? (this.block.distanceMeters ?? 0)
      : (this.block.durationSeconds ?? 0);
    this.set(Math.max(this.byDistance ? 25 : 5, current + delta));
  }

  set(value: number): void {
    const amount = this.byDistance ? { meters: value } : { seconds: value };
    this.edit.emit({ block: withAmount(this.block, amount), field: 'amount' });
  }

  typed(raw: string): void {
    const value = this.byDistance ? parseFloat(raw) : parseClock(raw);
    if (value == null || !Number.isFinite(value) || value <= 0) {
      this.invalid = true;
      return;
    }
    this.set(value);
  }
}
