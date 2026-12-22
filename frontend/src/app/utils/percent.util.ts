import { formatFixed } from '../components/shared/format/format.utils';
import { uiLocale } from './locale.util';

/** The percent sign after a number, as the UI language writes it: "62%", "62 %" in French. */
export function percentSign(): string {
  return uiLocale().startsWith('fr') ? '\u00a0%' : '%';
}

/** A percentage in the UI language: "62%", "2.9%" / "62 %", "2,9 %". */
export function formatPercent(value: number, decimals = 0): string {
  return formatFixed(value, decimals) + percentSign();
}
