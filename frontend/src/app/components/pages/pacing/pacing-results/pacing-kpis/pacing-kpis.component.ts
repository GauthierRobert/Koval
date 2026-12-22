import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PacingPlanResponse, PacingSegment } from '../../../../../services/pacing.service';
import { basisText, formatPacingClock, fuelText, TranslatedText } from '../pacing-results.format';
import { uiLocale } from '../../../../../utils/locale.util';
import { windEffect } from '../../../../../utils/wind.util';
import { formatFixed, formatSigned } from '../../../../shared/format/format.utils';

interface Kpi {
  labelKey: string;
  value: string;
  /** Translated value, shown instead of `value`. */
  valueKey?: string;
  valueParams?: Record<string, string | number>;
  subKey?: string;
  subParams?: Record<string, string | number>;
  sub?: string;
  primary?: boolean;
}

/** The handful of numbers an athlete checks first: split, effort, speed or pace, fuel and energy. */
@Component({
  selector: 'app-pacing-kpis',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './pacing-kpis.component.html',
  styleUrl: './pacing-kpis.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingKpisComponent {
  readonly plan = input.required<PacingPlanResponse>();
  readonly activeTab = input.required<string>();
  readonly ftp = input<number | undefined>();
  readonly weightKg = input<number | undefined>();

  /** Swim + bike + run, without transitions; only when the plan has more than one discipline. */
  readonly raceTotal = computed(() => {
    const p = this.plan();
    const parts = [p.swimSummary, p.bikeSummary, p.runSummary].filter((s) => s != null);
    if (parts.length < 2) return null;
    return formatPacingClock(parts.reduce((sum, s) => sum + s!.estimatedTotalTime, 0));
  });

  readonly kpis = computed<Kpi[]>(() => {
    const p = this.plan();
    const tab = this.activeTab();
    if (tab === 'SWIM' && p.swimSummary) {
      const s = p.swimSummary;
      return [
        {
          labelKey: 'PACING.RESULTS.KPI_SWIM_SPLIT',
          value: formatPacingClock(s.estimatedTotalTime),
          primary: true,
          subKey: 'PACING.RESULTS.KPI_SPLIT_SUB',
        },
        {
          labelKey: 'PACING.RESULTS.KPI_PACE',
          value: s.averagePace ?? '–',
          ...translated(basisText(s.targetBasis), s.targetBasis),
        },
        { labelKey: 'PACING.STAT_DISTANCE', value: `${Math.round(s.totalDistance)} m` },
      ];
    }
    const summary = tab === 'RUN' ? p.runSummary : p.bikeSummary;
    const segments = (tab === 'RUN' ? p.runSegments : p.bikeSegments) ?? [];
    if (!summary) return [];

    const kpis: Kpi[] = [
      {
        labelKey: tab === 'RUN' ? 'PACING.RESULTS.KPI_RUN_SPLIT' : 'PACING.RESULTS.KPI_BIKE_SPLIT',
        value: formatPacingClock(summary.estimatedTotalTime),
        primary: true,
        subKey: 'PACING.RESULTS.KPI_SPLIT_SUB',
      },
    ];
    if (tab === 'RUN') {
      kpis.push({
        labelKey: 'PACING.RESULTS.KPI_AVG_PACE',
        value: summary.averagePace ?? '–',
        ...translated(basisText(summary.targetBasis), summary.targetBasis),
      });
    } else {
      kpis.push(this.effortKpi(summary.normalizedPower, summary.averagePower));
    }
    const speeds = segments.map((s) => s.estimatedSpeedKmh ?? 0).filter((v) => v > 0);
    const avgSpeed =
      summary.estimatedTotalTime > 0
        ? (summary.totalDistance / summary.estimatedTotalTime) * 3.6
        : 0;
    kpis.push({
      labelKey: 'PACING.RESULTS.KPI_AVG_SPEED',
      value: `${formatFixed(avgSpeed, 1)} km/h`,
      ...(speeds.length
        ? {
            subKey: 'PACING.RESULTS.KPI_SPEED_RANGE',
            subParams: {
              min: Math.round(Math.min(...speeds)),
              max: Math.round(Math.max(...speeds)),
            },
          }
        : {}),
    });
    kpis.push({
      labelKey: 'PACING.RESULTS.KPI_FUEL',
      value: '',
      valueKey: 'PACING.RESULTS.KPI_FEEDS',
      valueParams: { count: feedCount(segments) },
      ...translated(fuelText(summary.nutritionPlan), summary.nutritionPlan),
    });
    kpis.push({
      labelKey: 'PACING.RESULTS.KPI_ENERGY',
      value: `${summary.totalCalories.toLocaleString(uiLocale())} kcal`,
    });
    // Head and tail wind that balance out change nothing: no tile for that.
    const wind = summary.averageHeadwindKmh;
    if (tab !== 'RUN' && wind != null && windEffect(wind) !== 'cross') kpis.push(windKpi(wind));
    return kpis;
  });

  private effortKpi(np: number | undefined, avg: number | undefined): Kpi {
    const ftp = this.ftp();
    const weight = this.weightKg();
    const effort = np ?? avg ?? 0;
    const params: Record<string, string | number> = { avg: avg ?? '–' };
    params['intensity'] = ftp ? formatFixed(effort / ftp, 2) : '–';
    params['wkg'] = weight ? formatFixed(effort / weight, 1) : '–';
    return {
      labelKey: np != null ? 'PACING.RESULTS.KPI_NP' : 'PACING.STAT_AVG_POWER',
      value: `${effort} W`,
      subKey: np != null ? 'PACING.RESULTS.KPI_NP_SUB' : undefined,
      subParams: params,
    };
  }
}

/** Mean head (+) / tail (-) wind over the bike leg. */
function windKpi(headwindKmh: number): Kpi {
  const effect = windEffect(headwindKmh);
  return {
    labelKey: 'PACING.RESULTS.KPI_WIND',
    value: `${formatSigned(headwindKmh, 1)} km/h`,
    subKey: `PACING.RESULTS.KPI_WIND_${effect.toUpperCase()}`,
  };
}

function feedCount(segments: PacingSegment[]): number {
  return segments.filter((s) => s.nutritionSuggestion).length;
}

/** The note under a number: translated when the backend's sentence is known, else as sent. */
function translated(
  text: TranslatedText | null,
  raw: string | undefined | null,
): Pick<Kpi, 'subKey' | 'subParams' | 'sub'> {
  return text ? { subKey: text.key, subParams: text.params } : { sub: raw ?? '' };
}
