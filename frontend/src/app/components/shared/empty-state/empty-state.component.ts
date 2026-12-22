import { booleanAttribute, ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { UiIconName } from '../icon/ui-icon.shapes';

/**
 * Standard empty state: icon, title, one line of explanation and the next step (projected
 * buttons, one of them `.btn-primary`). Use it wherever a list, table or chart has nothing.
 *
 *   <app-empty-state glyph="calendar" [title]="…" [caption]="…">
 *     <button type="button" class="btn-primary">…</button>
 *   </app-empty-state>
 *
 * `glyph` draws an icon of the Koval set; to project your own, use `<svg icon>`.
 * `level` is the title's heading level: 2 when it stands alone under the page title, 3 (default)
 * inside a section that has its own heading.
 * `bare` removes the surface: inside a panel, a dialog or a menu, where a box in a box is noise.
 */
@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty" [class.empty--bare]="bare()" role="status" aria-live="polite">
      @if (glyph(); as name) {
        <div class="empty__icon" aria-hidden="true">
          <svg [appIcon]="name" width="28" height="28"></svg>
        </div>
      } @else if (icon()) {
        <div class="empty__icon" aria-hidden="true">
          <ng-content select="[icon]" />
        </div>
      }
      <div class="empty__title" role="heading" [attr.aria-level]="level()">{{ title() }}</div>
      @if (caption(); as c) {
        <p class="empty__caption">{{ c }}</p>
      }
      <div class="empty__cta">
        <ng-content />
      </div>
    </div>
  `,
  styles: [
    `
      .empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-sm);
        text-align: center;
        padding: var(--space-xl) var(--space-lg);
        background: var(--card-bg);
        border-radius: var(--card-radius);
        color: var(--text-muted);
      }
      .empty--bare {
        padding: var(--space-lg) var(--space-md);
        background: none;
      }
      .empty__icon {
        display: grid;
        place-items: center;
        width: 56px;
        height: 56px;
        margin-bottom: var(--space-xs);
        border-radius: var(--radius-circle);
        background: var(--accent-subtle);
        color: var(--accent-text);
      }
      .empty__icon:empty {
        display: none;
      }
      .empty__title {
        margin: 0;
        color: var(--text-color);
        font-family: var(--font-display);
        font-size: var(--text-lg);
        font-weight: var(--weight-semibold);
        text-wrap: balance;
      }
      .empty__caption {
        margin: 0;
        font-size: var(--text-base);
        line-height: 1.45;
        color: var(--text-muted);
        max-width: 44ch;
        text-wrap: pretty;
      }
      .empty__cta:empty {
        display: none;
      }
      .empty__cta {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: var(--space-sm);
        margin-top: var(--space-sm);
      }
    `,
  ],
})
export class EmptyStateComponent {
  readonly title = input.required<string>();
  readonly caption = input<string | undefined>(undefined);
  readonly icon = input<boolean>(true);
  readonly glyph = input<UiIconName | undefined>(undefined);
  readonly bare = input(false, { transform: booleanAttribute });
  readonly level = input<2 | 3>(3);
}
