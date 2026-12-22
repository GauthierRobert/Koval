import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../shared/icon/icon.component';
import { AnalysisSection } from './analysis-sections';

/** Title of a deep-dive section and the question it answers; folds the section on a phone. */
@Component({
  selector: 'app-section-heading',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  template: `
    @let s = section();
    <div class="text">
      <h2 class="ui-head__title title" [id]="titleId()">
        @if (foldable()) {
          <button
            type="button"
            class="toggle"
            [attr.aria-expanded]="open()"
            (click)="toggled.emit()"
          >
            {{ s.labelKey | translate }}
            @if (s.count) {
              <span class="count">{{ s.count }}</span>
            }
            <svg appIcon="chevron-down" class="chevron" aria-hidden="true"></svg>
          </button>
        } @else {
          {{ s.labelKey | translate }}
          @if (s.count) {
            <span class="count">{{ s.count }}</span>
          }
        }
      </h2>
      <p class="ui-head__sub">{{ s.askKey | translate }}</p>
    </div>
  `,
  styles: `
    :host {
      display: block;
      position: relative;
    }

    .title {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
    }

    .count {
      min-width: 22px;
      padding: 2px var(--space-xs);
      border-radius: var(--radius-sm);
      background: var(--overlay-5);
      font-size: var(--text-xs);
      font-weight: 600;
      text-align: center;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }

    .toggle {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      width: 100%;
      min-height: 32px;
      padding: 0;
      background: none;
      border: none;
      font: inherit;
      letter-spacing: inherit;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }

    /* The whole heading, question included, is the target. */
    .toggle::after {
      content: '';
      position: absolute;
      inset: 0;
    }

    .chevron {
      margin-left: auto;
      width: 18px;
      height: 18px;
      color: var(--text-muted);
      transition: transform var(--transition-fast);
    }

    .toggle[aria-expanded='true'] .chevron {
      transform: rotate(180deg);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionHeadingComponent {
  readonly section = input.required<AnalysisSection>();
  readonly titleId = input.required<string>();
  readonly foldable = input(false);
  readonly open = input(true);

  readonly toggled = output<void>();
}
