import { VolumeEntry } from '../../../../services/analytics.service';
import {
  fillPeriods,
  formatTooltipValue,
  getTotalValue,
  periodKey,
  VolumeMetric,
  VolumeSpan,
} from '../../../shared/volume-chart/volume-chart.utils';

export interface VolumeSummary {
  key: string;
  params: { average: string; current: string };
}

/**
 * The sentence above the volume chart: the average of the finished weeks (or months) of the
 * span, empty ones included, and where the running one stands. `null` without a finished one.
 */
export function volumeSummary(
  entries: VolumeEntry[],
  span: VolumeSpan,
  metric: VolumeMetric,
  today = new Date(),
): VolumeSummary | null {
  const running = periodKey(today, span.groupBy);
  const periods = fillPeriods(entries, span);
  const done = periods.filter((e) => e.period !== running);
  if (!done.length) return null;
  const total = done.reduce((sum, e) => sum + getTotalValue(e, metric), 0);
  const current = periods.find((e) => e.period === running);
  const unit = span.groupBy === 'week' ? 'WEEK' : 'MONTH';
  return {
    key: `ANALYTICS.VOLUME_AVERAGE_${unit}${current ? '_CURRENT' : ''}`,
    params: {
      average: formatTooltipValue(total / done.length, metric),
      current: current ? formatTooltipValue(getTotalValue(current, metric), metric) : '',
    },
  };
}
