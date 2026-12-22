import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { formatPace, PlanDetail, TerrainSection } from '../../pacing-terrain-sections';
import { ProfileMetric } from '../course-profile/course-profile.geometry';
import { formatKm, formatPacingClock, formatPacingSplit } from '../pacing-results.format';
import { WindEffect, windEffect } from '../../../../../utils/wind.util';

import { IconComponent } from '../../../../shared/icon/icon.component';
import { formatFixed } from '../../../../shared/format/format.utils';

interface PlanRow {
  index: number;
  kindKey: string;
  kind: string;
  lengthKm: string;
  grade: string;
  elevation: string;
  range: string;
  target: string;
  targetRange: string;
  second: string;
  split: string;
  clock: string;
  feeds: string;
  feedSuggestion: string | null;
  /** Head/tail wind over the section, when wind was modelled. */
  wind: { effect: WindEffect; kmh: number } | null;
}

const DETAILS: PlanDetail[] = ['coarse', 'normal', 'fine'];

/** The race plan: one row per terrain section with what to hold, how fast it goes and when it ends. */
@Component({
  selector: 'app-pacing-plan-table',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  templateUrl: './pacing-plan-table.component.html',
  styleUrl: './pacing-plan-table.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingPlanTableComponent {
  readonly sections = input.required<TerrainSection[]>();
  readonly metric = input<ProfileMetric>('power');
  readonly detail = input<PlanDetail>('normal');
  readonly highlightedSection = input<number | null>(null);
  readonly detailChange = output<PlanDetail>();
  readonly sectionHover = output<number | null>();

  readonly details = DETAILS;

  readonly heads = computed(() => {
    const metric = this.metric();
    if (metric === 'pace')
      return { target: 'PACING.RESULTS.COL_PACE', second: 'PACING.RESULTS.COL_SPEED' };
    if (metric === 'speed')
      return { target: 'PACING.RESULTS.COL_SPEED', second: 'PACING.RESULTS.COL_POWER' };
    return { target: 'PACING.RESULTS.COL_HOLD', second: 'PACING.RESULTS.COL_SPEED' };
  });

  readonly rows = computed<PlanRow[]>(() => {
    const metric = this.metric();
    return this.sections().map((s) => {
      const climbing = s.kind !== 'descent';
      const speed = `${formatFixed(s.meanSpeedKmh, 1)} km/h`;
      let target = speed;
      let targetRange = '';
      let second = speed;
      if (metric === 'power' && s.targetPower != null) {
        target = `${s.targetPower} W`;
        targetRange = `${s.powerLow}–${s.powerHigh} W`;
      } else if (metric === 'speed') {
        second = s.targetPower != null ? `${s.targetPower} W` : '–';
      } else if (metric === 'pace' && s.paceSecPerKm != null) {
        target = `${formatPace(s.paceSecPerKm)} /km`;
        targetRange = `${formatPace(s.paceFast!)}–${formatPace(s.paceSlow!)}`;
      }
      return {
        index: s.index,
        kindKey: s.kind,
        kind: kindLabelKey(s),
        lengthKm: formatKm(s.distance),
        grade: `${s.meanGradient > 0 ? '+' : ''}${formatFixed(s.meanGradient, 1)}%`,
        elevation: climbing ? `+${s.elevationGain} m` : `−${s.elevationLoss} m`,
        range: `${formatKm(s.startDistance)} → ${formatKm(s.endDistance)}`,
        target,
        targetRange,
        second,
        split: formatPacingSplit(s.totalTime),
        clock: formatPacingClock(s.clockAtEnd),
        feeds: s.feeds.map((f) => `km ${formatKm(f.distance)}`).join(', '),
        feedSuggestion: s.feeds[0]?.suggestion ?? null,
        wind:
          s.headwindKmh != null
            ? { effect: windEffect(s.headwindKmh), kmh: Math.round(Math.abs(s.headwindKmh)) }
            : null,
      };
    });
  });
}

function kindLabelKey(s: TerrainSection): string {
  if (s.kind === 'climb') return s.steep ? 'PACING.RESULTS.STEEP_CLIMB' : 'PACING.RESULTS.CLIMB';
  if (s.kind === 'descent')
    return s.steep ? 'PACING.RESULTS.STEEP_DESCENT' : 'PACING.RESULTS.DESCENT';
  return 'PACING.RESULTS.ROLLING';
}
