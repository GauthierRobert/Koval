import { inject, Pipe, PipeTransform } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/** The key for a count: `KEY_ONE` for one, and for none in French ("0 séance"); `KEY` otherwise. */
export function countKey(key: string, count: number, lang: string | null | undefined): string {
  return count === 1 || (count === 0 && !!lang?.startsWith('fr')) ? `${key}_ONE` : key;
}

/**
 * `{{ 'PLANS.WORKOUT_COUNT' | countKey: n | translate: { count: n } }}`. The `_ONE` text must use
 * `{{count}}`, since French shows it for 0 too.
 */
@Pipe({ name: 'countKey', standalone: true, pure: false })
export class CountKeyPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(key: string, count: number): string {
    return countKey(key, count, this.translate.getCurrentLang());
  }
}
