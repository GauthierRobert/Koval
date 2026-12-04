import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, map } from 'rxjs';
import { Training, WorkoutBlock } from '../../../../models/training.model';
import { AuthService } from '../../../../services/auth.service';
import { DurationEstimationService } from '../../../../services/duration-estimation.service';
import { ZoneClassificationService } from '../../../../services/zone-classification.service';
import { LegSport } from '../../../shared/workout-sheet/workout-sheet.model';
import { measureElement } from '../../../shared/workout-sheet/workout-sheet.utils';
import { formatKm } from '../../../shared/workout-sheet/workout-sheet-format';
import { formatTimeHMS } from '../../../shared/format/format.utils';

interface PreviewInput {
  block: WorkoutBlock;
  sport: LegSport | null;
}

/**
 * Live one-line reading of the block being edited, in the sport's own units:
 * "100 Freestyle @ 1:45 /100 m · on 2:00 · ≈ 15 s rest", "12:00 @ 225 W · 90% FTP · Z3".
 */
@Component({
  selector: 'app-block-preview',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe],
  templateUrl: './block-preview.component.html',
  styleUrl: './block-preview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlockPreviewComponent {
  private auth = inject(AuthService);
  private duration = inject(DurationEstimationService);
  private zones = inject(ZoneClassificationService);
  private input$ = new BehaviorSubject<PreviewInput | null>(null);

  /** The block as the form currently describes it, and the sport it is done in (null: no units). */
  @Input() set preview(value: PreviewInput | null) {
    this.input$.next(value);
  }

  readonly vm$ = combineLatest([this.input$, this.auth.user$]).pipe(
    map(([input, user]) => {
      if (!input?.sport) return null;
      const { block, sport } = input;
      const m = measureElement(block, sport, {
        user,
        estimate: (b, s) => {
          const t = { sportType: s } as Training;
          return {
            seconds: this.duration.estimateDuration(b, t, null),
            meters: this.duration.estimateDistance(b, t, null),
          };
        },
        zoneOf: () => null,
      });
      const pct = block.type === 'RAMP' ? block.intensityEnd : block.intensityTarget;
      const zones = this.zones.defaultZonesBySport[sport];
      const zone = pct ? zones[this.zones.classifyZone(pct, zones)]?.label : null;
      // The measure the block is not written in: time for a distance, distance for a timed run.
      const estimate =
        !block.durationSeconds && m.seconds
          ? formatTimeHMS(m.seconds)
          : sport === 'RUNNING' && m.meters
            ? formatKm(m.meters)
            : '';
      return { line: m.line, sport, zone, estimate };
    }),
  );
}
