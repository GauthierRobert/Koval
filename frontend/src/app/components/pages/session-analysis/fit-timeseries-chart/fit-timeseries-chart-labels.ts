import { ChartLabels } from './renderer/render-types';

/** Translated texts the canvas renderer draws (lane titles, drift legend). */
export function buildChartLabels(t: (key: string) => string): ChartLabels {
  return {
    baseline: t('SESSION_ANALYSIS.CHART_BASELINE'),
    hrPct: t('SESSION_ANALYSIS.CHART_HR_PCT'),
    powerPct: t('SESSION_ANALYSIS.CHART_POWER_PCT'),
    speedPct: t('SESSION_ANALYSIS.CHART_SPEED_PCT'),
    power: t('SESSION_ANALYSIS.CHART_LANE_POWER'),
    speed: t('SESSION_ANALYSIS.CHART_LANE_SPEED'),
    pace: t('SESSION_ANALYSIS.CHART_LANE_PACE'),
    heartRate: t('SESSION_ANALYSIS.CHART_LANE_HR'),
    cadence: t('SESSION_ANALYSIS.CHART_LANE_CADENCE'),
    elevation: t('SESSION_ANALYSIS.CHART_LANE_ELEVATION'),
    drift: t('SESSION_ANALYSIS.CHART_LANE_DRIFT'),
  };
}
