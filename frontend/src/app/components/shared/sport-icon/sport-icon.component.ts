import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconShapeComponent } from '../icon/icon.component';
import { Sport, SPORT_SHAPES } from './sport-icon.shapes';

const SPORT_COLORS: Record<Sport, string> = {
  CYCLING: 'var(--sport-cycling)',
  RUNNING: 'var(--sport-icon-running, var(--sport-running))',
  SWIMMING: 'var(--sport-icon-swimming, var(--sport-swimming))',
  BRICK: 'var(--sport-triathlon)',
  GYM: 'var(--text-muted)',
};

@Component({
  selector: 'app-sport-icon',
  standalone: true,
  imports: [IconShapeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [iconShape]="shape()"
      [attr.width]="size()"
      [attr.height]="size()"
      stroke-width="2"
      [style.color]="resolvedColor()"
      [attr.class]="className() || null"
      aria-hidden="true"
    ></svg>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
    `,
  ],
})
export class SportIconComponent {
  readonly sport = input<Sport>('CYCLING');
  readonly size = input<number>(24);
  readonly color = input<string>('');
  readonly className = input<string>('');

  readonly shape = computed(() => SPORT_SHAPES[this.sport()] ?? SPORT_SHAPES.CYCLING);
  readonly resolvedColor = computed(
    () => this.color() || SPORT_COLORS[this.sport()] || 'currentColor',
  );
}
