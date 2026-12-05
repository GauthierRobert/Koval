import {
  Attribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  input,
  Signal,
} from '@angular/core';
import { ICON_TINT_OPACITY, IconShape } from './icon-shape';
import { UI_ICON_SHAPES, UiIconName } from './ui-icon.shapes';

/**
 * Draws a glyph inside the host `<svg>`: tint layer, line work, solid accents.
 * The host svg stays in the caller's template, so the caller's scoped CSS,
 * classes, `width`/`height` and aria attributes apply to it as usual.
 */
const GLYPH_TEMPLATE = `
  @for (d of shape().tint ?? []; track $index) {
    <svg:path [attr.d]="d" fill="currentColor" [attr.fill-opacity]="filled() ? 1 : tintOpacity" stroke="none" />
  }
  @for (d of shape().stroke; track $index) {
    <svg:path [attr.d]="d" />
  }
  @for (d of shape().solid ?? []; track $index) {
    <svg:path [attr.d]="d" fill="currentColor" stroke="none" />
  }
`;

const GLYPH_HOST = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  focusable: 'false',
  '[attr.stroke-width]': 'strokeWidth',
};

@Directive()
abstract class GlyphBase {
  /** Fills the tint layer fully (e.g. an active favourite star). */
  readonly filled = input<boolean | null>(false);
  protected readonly tintOpacity = ICON_TINT_OPACITY;
  /** The host's own `stroke-width` attribute, or the set's default. */
  protected readonly strokeWidth: string;
  abstract readonly shape: Signal<IconShape>;

  protected constructor(strokeWidth: string | null) {
    this.strokeWidth = strokeWidth ?? '1.75';
  }
}

/**
 * Interface icon from the Koval set (`ui-icon.shapes.ts`).
 *
 * `<svg appIcon="trash" width="16" height="16" aria-hidden="true"></svg>`
 */
@Component({
  selector: 'svg[appIcon]',
  standalone: true,
  template: GLYPH_TEMPLATE,
  host: GLYPH_HOST,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IconComponent extends GlyphBase {
  readonly appIcon = input.required<UiIconName>();
  readonly shape = computed<IconShape>(() => UI_ICON_SHAPES[this.appIcon()]);

  constructor(@Attribute('stroke-width') strokeWidth: string | null) {
    super(strokeWidth);
  }
}

/** Same rendering for an arbitrary {@link IconShape} (sport, navigation, device glyphs). */
@Component({
  selector: 'svg[iconShape]',
  standalone: true,
  template: GLYPH_TEMPLATE,
  host: GLYPH_HOST,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IconShapeComponent extends GlyphBase {
  readonly iconShape = input.required<IconShape>();
  readonly shape = computed(() => this.iconShape());

  constructor(@Attribute('stroke-width') strokeWidth: string | null) {
    super(strokeWidth);
  }
}
