import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ClimbFigures,
  climbFigures,
  monumentClimb,
  MonumentClimbId,
} from '../../maps/world/monument-climbs';

/**
 * A famous climb in two figures, written the reader's way: `↗ 360 m · 12.6%`; a cobbled
 * sector of Paris-Roubaix by its length and its stars: `2.3 km · ★★★★★`.
 */
@Component({
  selector: 'app-climb-figures',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (!stars) {
      <span aria-hidden="true">↗ </span>
    }
    @if (figures.length < 1000) {
      {{ figures.length }} m
    } @else {
      {{ figures.length / 1000 | number: '1.1-1' }} km
    }
    ·
    @if (stars) {
      <span
        role="img"
        [attr.aria-label]="'GRANDMA_GAME.PAVE_STARS' | translate: { count: stars.length }"
        >{{ stars }}</span
      >
    } @else {
      {{ 'GRANDMA_GAME.PERCENT' | translate: { value: figures.gradient * 100 | number: '1.0-1' } }}
    }`,
  styles: `
    :host {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
  `,
})
export class ClimbFiguresComponent {
  figures!: ClimbFigures;
  /** The stars of a cobbled sector, as they are written (none: a climb). */
  stars = '';

  @Input({ required: true }) set climb(id: MonumentClimbId) {
    const climb = monumentClimb(id);
    this.figures = climbFigures(climb);
    this.stars = '★'.repeat(climb.pave ?? 0);
  }
}
