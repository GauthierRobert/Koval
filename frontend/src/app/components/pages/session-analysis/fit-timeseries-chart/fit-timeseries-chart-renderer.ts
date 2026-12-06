/**
 * Entry point of the stacked timeseries renderer: draws every lane (primary,
 * speed, heart rate, cadence, drift, elevation) and the shared time axis.
 * Each lane lives in its own module under `renderer/`.
 */
import { RenderCanvases, RenderInput, RenderResult } from './renderer/render-types';
import { buildHoverContext } from './renderer/hover-context';
import { drawPrimary } from './renderer/primary-lane';
import { drawCadence, drawHR, drawSpeed } from './renderer/metric-lanes';
import { drawDrift } from './renderer/drift-lane';
import { drawElevation } from './renderer/elevation-lane';
import { drawXAxis } from './renderer/time-axis';

export type {
  ChartLabels,
  RenderCanvases,
  RenderInput,
  RenderResult,
} from './renderer/render-types';

export function drawAll(canvases: RenderCanvases, input: RenderInput): RenderResult {
  const primary = input.showPrimary ? drawPrimary(canvases.primary, input) : { min: 0, max: 0 };
  const hoverCtx = buildHoverContext(input, primary.max);
  if (input.showSpeed) drawSpeed(canvases.speed, input, hoverCtx);
  drawHR(canvases.hr, input, hoverCtx);
  drawCadence(canvases.cad, input, hoverCtx);
  if (input.showDrift) drawDrift(canvases.drift, input);
  drawElevation(canvases.elev, input);
  drawXAxis(canvases.xAxis, input);
  return {
    primaryMin: primary.min,
    primaryMax: primary.max,
  };
}
