import { Zone } from '../../../../services/zone';

export type BlockMode = 'raw' | 'laps' | 'interpolated';

/** Display settings shared by every timeline chart of the comparison. */
export interface ChartDisplay {
  showPrimary: boolean;
  showSpeed: boolean;
  showHR: boolean;
  showCadence: boolean;
  showDrift: boolean;
  blockMode: BlockMode;
  smoothFactor: number;
  zoneFilters: Set<string>;
}

export interface ResolvedZones {
  zones: Zone[];
  referenceValue: number;
}

export const DEFAULT_CHART_DISPLAY: ChartDisplay = {
  showPrimary: true,
  showSpeed: false,
  showHR: true,
  showCadence: false,
  showDrift: false,
  blockMode: 'interpolated',
  smoothFactor: 10,
  zoneFilters: new Set<string>(),
};
