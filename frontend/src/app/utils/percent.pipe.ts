import { Pipe, PipeTransform } from '@angular/core';
import { formatPercent } from './percent.util';

/** `{{ 62 | pct }}`: "62%", "62 %" in French; `{{ grade | pct: 1 }}`: "5.0%" / "5,0 %". */
@Pipe({ name: 'pct', standalone: true })
export class PercentTextPipe implements PipeTransform {
  transform(value: number | null | undefined, decimals = 0): string {
    return value === null || value === undefined ? '—' : formatPercent(value, decimals);
  }
}
