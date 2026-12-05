import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconShapeComponent } from '../../shared/icon/icon.component';
import { NavIconName } from './nav-config';
import { NAV_ICON_SHAPES } from './nav-icon.shapes';

/** Navigation glyph (24×24 grid, 1.75 stroke + tint). Shapes live in `nav-icon.shapes.ts`. */
@Component({
  selector: 'app-nav-icon',
  standalone: true,
  imports: [IconShapeComponent],
  template: `<svg
    [iconShape]="shape()"
    [attr.width]="size()"
    [attr.height]="size()"
    aria-hidden="true"
  ></svg>`,
  styles: [':host{display:inline-flex;flex-shrink:0;line-height:0}'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavIconComponent {
  readonly name = input.required<NavIconName>();
  readonly size = input<number>(18);
  readonly shape = computed(() => NAV_ICON_SHAPES[this.name()] ?? { stroke: [] });
}
