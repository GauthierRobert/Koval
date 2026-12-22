import { VolumeEntry } from '../../../services/analytics.service';
import {
  formatTooltipValue,
  getTotalValue,
  roundRectPath,
  SPORT_LABEL_KEYS,
  StackSegment,
  VolumeMetric,
} from './volume-chart.utils';

export interface TooltipLine {
  label: string;
  value: string;
  /** Dot in front of the label; the first line, the total, has none. */
  color?: string;
}

interface LineContext {
  title: string;
  metric: VolumeMetric;
  translate: (key: string) => string;
  sportColors: Record<string, string>;
  fitnessColor: string;
}

/** The values of one bar: its total, each sport from the top down, and the fitness. */
export function volumeTooltipLines(
  entry: VolumeEntry,
  stack: StackSegment[],
  fitness: number | null | undefined,
  { title, metric, translate, sportColors, fitnessColor }: LineContext,
): TooltipLine[] {
  const lines: TooltipLine[] = [
    { label: title, value: formatTooltipValue(getTotalValue(entry, metric), metric) },
    ...stack
      .filter((s) => s.val > 0)
      .reverse()
      .map((s) => ({
        label: translate(SPORT_LABEL_KEYS[s.sport]),
        value: formatTooltipValue(s.val, metric),
        color: sportColors[s.sport],
      })),
  ];
  if (fitness != null) {
    lines.push({
      label: translate('VOLUME_CHART.FITNESS'),
      value: String(Math.round(fitness)),
      color: fitnessColor,
    });
  }
  return lines;
}

interface TooltipPlace {
  /** Middle of the bar it belongs to. */
  anchor: number;
  slot: number;
  /** Width of the canvas: the box stays inside it. */
  width: number;
  top: number;
  colors: { text: string; bg: string; font: string };
}

/** The values of one bar, in a box beside it. */
export function drawVolumeTooltip(
  ctx: CanvasRenderingContext2D,
  lines: TooltipLine[],
  { anchor, slot, width, top, colors }: TooltipPlace,
): void {
  const pad = 10;
  const lineH = 18;
  ctx.font = `600 11px ${colors.font}`;
  const textW = Math.max(...lines.map((l) => ctx.measureText(`${l.label}   ${l.value}`).width));
  const boxW = textW + pad * 2 + 14;
  const boxH = lines.length * lineH + pad * 2;
  let left = anchor + slot / 2 + 6;
  if (left + boxW > width - 4) left = Math.max(0, anchor - slot / 2 - boxW - 6);

  ctx.globalAlpha = 0.96;
  ctx.fillStyle = colors.bg;
  roundRectPath(ctx, left, top, boxW, boxH, 10);
  ctx.fill();
  ctx.strokeStyle = colors.text;
  ctx.globalAlpha = 0.15;
  ctx.lineWidth = 1;
  ctx.stroke();

  lines.forEach((line, k) => {
    const y = top + pad + k * lineH + lineH / 2;
    if (line.color) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = line.color;
      ctx.beginPath();
      ctx.arc(left + pad + 4, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = colors.text;
    ctx.globalAlpha = line.color ? 0.75 : 0.95;
    ctx.font = `${line.color ? 400 : 600} 11px ${colors.font}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(line.label, left + pad + (line.color ? 14 : 0), y);
    ctx.textAlign = 'right';
    ctx.fillText(line.value, left + boxW - pad, y);
  });
}
