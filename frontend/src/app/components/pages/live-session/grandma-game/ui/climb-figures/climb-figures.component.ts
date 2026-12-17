import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ClimbFigures,
  climbFigures,
  monumentClimb,
  MonumentClimbId,
} from '../../maps/world/monument-climbs';

/** A famous climb in two figures, written the reader's way: `↗ 360 m · 12.6%`. */
@Component({
  selector: 'app-climb-figures',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span aria-hidden="true">↗ </span>
    @if (figures.length < 1000) {
      {{ figures.length }} m
    } @else {
      {{ figures.length / 1000 | number: '1.1-1' }} km
    }
    ·
    {{ 'GRANDMA_GAME.PERCENT' | translate: { value: figures.gradient * 100 | number: '1.0-1' } }}`,
  styles: `
    :host {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
  `,
})
export class ClimbFiguresComponent {
  figures!: ClimbFigures;

  @Input({ required: true }) set climb(id: MonumentClimbId) {
    this.figures = climbFigures(monumentClimb(id));
  }
}
