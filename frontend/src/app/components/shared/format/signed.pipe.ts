import { Pipe, PipeTransform } from '@angular/core';
import { formatSigned } from './format.utils';

/** `{{ form.tsb | signed }}`: "+12", "\u22124", "0"; `signed: 1` keeps one decimal. See formatSigned. */
@Pipe({ name: 'signed', standalone: true })
export class SignedPipe implements PipeTransform {
  transform(value: number | null | undefined, decimals = 0): string {
    return formatSigned(value, decimals);
  }
}
