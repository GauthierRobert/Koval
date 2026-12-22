import { FitRecord } from '../../../../../services/metrics.service';
import { BlockSummary } from '../../../../../services/workout-execution.service';
import { ZoneBlock } from '../../../../../services/zone';
import { DriftCurves } from '../fit-timeseries-chart.utils';
import { ThemeColors } from '../fit-timeseries-chart-theme';

export interface RenderCanvases {
  primary?: HTMLCanvasElement | null;
  speed?: HTMLCanvasElement | null;
  hr?: HTMLCanvasElement | null;
  cad?: HTMLCanvasElement | null;
  drift?: HTMLCanvasElement | null;
  elev?: HTMLCanvasElement | null;
  xAxis?: HTMLCanvasElement | null;
}

export interface RenderInput {
  records: FitRecord[];
  downsampled: FitRecord[];
  sportType: string;
  ftp: number | null;
  zoneBlocks: ZoneBlock[];
  /** When non-empty, zones not in this set render dimmed. Empty/null = no filter. */
  zoneFilters: Set<string> | null;
  blockSummaries: BlockSummary[];
  blockColors: string[];
  showBlocks: boolean;
  showPrimary: boolean;
  showSpeed: boolean;
  showHR: boolean;
  showCadence: boolean;
  showDrift: boolean;
  hasElevation: boolean;
  driftCurves: DriftCurves | null;
  hoverIdx: number | null;
  theme: ThemeColors;
  /** Visible time window in elapsed seconds from session start. null = full range. */
  viewStartSec: number | null;
  viewEndSec: number | null;
  /** Translated text drawn on the drift panel. */
  labels: ChartLabels;
}

export interface ChartLabels {
  baseline: string;
  hrPct: string;
  powerPct: string;
  speedPct: string;
  /** Lane titles drawn above each panel. */
  power: string;
  speed: string;
  pace: string;
  heartRate: string;
  cadence: string;
  elevation: string;
  drift: string;
}

export interface RenderResult {
  primaryMin: number;
  primaryMax: number;
}

export const isCycling = (sportType: string) => sportType === 'CYCLING';
export const isSwimming = (sportType: string) => sportType === 'SWIMMING';

export const useZoneBlocks = (input: RenderInput): boolean =>
  input.showBlocks && input.zoneBlocks.length > 0;
export const usePlannedBlocks = (input: RenderInput): boolean =>
  input.showBlocks && !useZoneBlocks(input) && input.blockSummaries.length > 0;
