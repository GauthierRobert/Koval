import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { BlockPath } from '../model/builder-blocks';
import { formatClock } from '../model/builder-metrics';
import { SegmentView } from '../model/builder-view';
import { ZoneOption } from '../builder-units.service';

interface GridLine {
  bottom: number;
  label: string;
  threshold: boolean;
}

interface Tick {
  left: number;
  label: string;
  align: 'start' | 'center' | 'end';
}

const TICK_STEPS = [60, 120, 300, 600, 900, 1800, 3600];

/** The workout's shape: one bar per played block, coloured by zone. Click a bar to edit it. */
@Component({
  selector: 'app-builder-profile',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './builder-profile.component.html',
  styleUrl: './builder-profile.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderProfileComponent {
  @Input({ required: true }) segments: SegmentView[] = [];
  @Input() anySelected = false;
  @Input() legend: ZoneOption[] = [];
  @Output() pick = new EventEmitter<BlockPath>();

  lines: GridLine[] = [];
  ticks: Tick[] = [];

  @Input({ required: true }) set scale(scale: number) {
    const pcts = [50, 75, 100, 125, 150, 200, 250].filter((p) => p < scale);
    this.lines = pcts.map((p) => ({
      bottom: (p / scale) * 100,
      label: `${p}%`,
      threshold: p === 100,
    }));
  }

  @Input({ required: true }) set seconds(total: number) {
    if (!total) {
      this.ticks = [];
      return;
    }
    const step = TICK_STEPS.find((s) => total / s <= 8) ?? 3600;
    const ticks: Tick[] = [];
    for (let t = 0; t <= total; t += step) {
      const left = (t / total) * 100;
      // Leave room for the end label so the last two never overlap.
      if (t > 0 && left > 86) break;
      ticks.push({ left, label: formatClock(t), align: t === 0 ? 'start' : 'center' });
    }
    ticks.push({ left: 100, label: formatClock(total), align: 'end' });
    this.ticks = ticks;
  }
}
