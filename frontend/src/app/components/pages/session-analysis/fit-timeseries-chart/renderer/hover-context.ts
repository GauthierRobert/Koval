import { HoverContext } from '../fit-timeseries-chart-tooltip';
import { RenderInput } from './render-types';

export function buildHoverContext(input: RenderInput, primaryMax: number): HoverContext | null {
  if (input.hoverIdx === null) return null;
  return {
    records: input.records,
    downsampled: input.downsampled,
    sportType: input.sportType,
    zoneBlocks: input.zoneBlocks,
    blockSummaries: input.blockSummaries,
    showBlocks: input.showBlocks,
    primaryMax,
    showPrimary: input.showPrimary,
    showHR: input.showHR,
    showCadence: input.showCadence,
    hasElevation: input.hasElevation,
    showDrift: input.showDrift,
    driftCurves: input.driftCurves,
    accentHex: input.theme.accentHex,
    hoverIdx: input.hoverIdx,
  };
}
