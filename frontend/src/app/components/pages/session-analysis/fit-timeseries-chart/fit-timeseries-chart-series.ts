import { FitRecord } from '../../../../services/metrics.service';
import { computeDriftCurves, downsample, DriftCurves } from './fit-timeseries-chart.utils';
import { detectChannels, pickBucketSec } from './fit-timeseries-chart-viewport';

/**
 * Data derived from the records once per input change: which channels exist, the
 * drift curves, the downsampled series, and the primary lane's value range as last
 * drawn (used to anchor the tooltip on the curve).
 */
export class ChartSeries {
  hasElevation = false;
  hasPower = false;
  hasSpeed = false;
  hasCadence = false;
  hasDrift = false;
  driftCurves: DriftCurves | null = null;
  /** Downsampled records used for raw-mode line drawing to avoid canvas perf issues. */
  downsampled: FitRecord[] = [];
  primaryMin = 0;
  primaryMax = 0;

  update(records: FitRecord[], sportType: string): void {
    const channels = detectChannels(records);
    this.hasElevation = channels.hasElevation;
    this.hasPower = channels.hasPower;
    this.hasSpeed = channels.hasSpeed;
    this.hasCadence = channels.hasCadence;
    this.driftCurves = computeDriftCurves(records, sportType);
    this.hasDrift = this.driftCurves !== null;
    this.downsampled = downsample(records, pickBucketSec(records));
  }
}
