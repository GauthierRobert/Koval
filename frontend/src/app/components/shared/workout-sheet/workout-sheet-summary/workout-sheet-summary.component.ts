import { ChangeDetectionStrategy, Component, HostBinding, Input, OnChanges } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { formatDuration, formatFixed } from '../../format/format.utils';
import { sportColor } from '../../../../utils/sport-color.util';
import { WorkoutSheet } from '../workout-sheet.model';
import { formatKm, formatMeters } from '../workout-sheet-format';

interface SummaryStat {
  value: string;
  labelKey: string;
  /** Prefix "~" and italics: the value is estimated from the athlete's thresholds. */
  estimated: boolean;
}

/**
 * Headline numbers of a workout in the unit it is written in (metres for swim, time for bike),
 * then the split bar: by stroke, by zone or by leg.
 */
@Component({
  selector: 'app-workout-sheet-summary',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './workout-sheet-summary.component.html',
  styleUrl: './workout-sheet-summary.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutSheetSummaryComponent implements OnChanges {
  @Input({ required: true }) sheet!: WorkoutSheet;
  @Input() tss: number | null | undefined = null;
  @Input() intensityFactor: number | null | undefined = null;
  /** True when durations come from distance estimates rather than the workout itself. */
  @Input() durationEstimated = false;
  /** Denser figures and a thinner split bar, for a header card. */
  @HostBinding('class.compact') @Input() compact = false;

  /** False when the page already shows the same split elsewhere. */
  @Input() showSplit = true;

  stats: SummaryStat[] = [];
  heroColor = '';

  ngOnChanges(): void {
    const s = this.sheet;
    this.heroColor = s.sport === 'BRICK' ? 'var(--text-color)' : sportColor(s.sport);
    const duration: SummaryStat = {
      value: formatDuration(s.totalSeconds),
      labelKey: 'WORKOUT_SHEET.STAT_DURATION',
      estimated: this.durationEstimated,
    };
    const tss: SummaryStat[] = this.tss
      ? [
          {
            value: String(Math.round(this.tss)),
            labelKey: 'WORKOUT_SHEET.STAT_TSS',
            estimated: false,
          },
        ]
      : [];
    const intensity: SummaryStat[] = this.intensityFactor
      ? [
          {
            value: formatFixed(this.intensityFactor, 2),
            labelKey: 'WORKOUT_SHEET.STAT_IF',
            estimated: false,
          },
        ]
      : [];
    // Without a warm-up or cool-down it would repeat the duration.
    const mainTime: SummaryStat[] =
      s.mainSeconds < s.totalSeconds
        ? [
            {
              value: formatDuration(s.mainSeconds),
              labelKey: 'WORKOUT_SHEET.STAT_MAIN_SET',
              estimated: false,
            },
          ]
        : [];

    if (s.sport === 'SWIMMING') {
      this.stats = [
        {
          value: formatMeters(s.totalMeters),
          labelKey: 'WORKOUT_SHEET.STAT_DISTANCE',
          estimated: false,
        },
        { ...duration, estimated: true, labelKey: 'WORKOUT_SHEET.STAT_EST_DURATION' },
        {
          value: formatMeters(s.mainMeters),
          labelKey: 'WORKOUT_SHEET.STAT_MAIN_SET',
          estimated: false,
        },
        ...tss,
      ];
    } else if (s.sport === 'RUNNING') {
      const distance: SummaryStat = {
        value: formatKm(s.totalMeters),
        labelKey: 'WORKOUT_SHEET.STAT_DISTANCE',
        estimated: s.heroMode !== 'DISTANCE',
      };
      const pair =
        s.heroMode === 'DISTANCE'
          ? [distance, { ...duration, estimated: true }]
          : [duration, distance];
      this.stats = [...pair.filter((p) => p.value && p.value !== '0 m'), ...tss, ...mainTime];
    } else if (s.sport === 'BRICK') {
      this.stats = [
        duration,
        ...tss,
        ...s.legs.map((l) => ({
          value:
            l.sport === 'CYCLING'
              ? formatDuration(l.seconds)
              : `${formatDuration(l.seconds)} · ${formatKm(l.meters)}`,
          labelKey: `SPORT.${l.sport}`,
          estimated: false,
        })),
      ];
    } else {
      this.stats = [duration, ...tss, ...intensity, ...mainTime];
    }
    this.stats = this.stats.slice(0, 4);
  }
}
