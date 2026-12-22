import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { IconComponent } from '../../../shared/icon/icon.component';
import { UiIconName } from '../../../shared/icon/ui-icon.shapes';

export type PlanCreateMode = 'ai' | 'manual' | 'text';

interface ModeOption {
  mode: PlanCreateMode;
  icon: UiIconName;
  key: string;
}

/** First question when creating a plan: with AI, manually or from text. Nothing is preselected. */
@Component({
  selector: 'app-plan-create-chooser',
  standalone: true,
  imports: [TranslatePipe, ModalShellComponent, IconComponent],
  template: `
    <app-modal-shell
      #modal
      size="md"
      [title]="'PLANS.CHOOSE_TITLE' | translate"
      [subtitle]="'PLANS.CHOOSE_SUBTITLE' | translate"
      (closed)="closed.emit()"
    >
      <ul class="modes" role="list">
        @for (opt of options; track opt.mode) {
          <li>
            <button
              type="button"
              class="mode"
              [attr.data-testid]="'plan-create-' + opt.mode"
              (click)="chosen.emit(opt.mode)"
            >
              <span class="mode-icon" aria-hidden="true">
                <svg [appIcon]="opt.icon" width="22" height="22" stroke-width="1.9"></svg>
              </span>
              <span class="mode-text">
                <span class="mode-name">
                  {{ opt.key + '_TITLE' | translate }}
                  @if (opt.mode === 'ai') {
                    <span class="ui-tag mode-tag">{{ 'PLANS.CHOOSE_AI_TAG' | translate }}</span>
                  }
                </span>
                <span class="mode-desc">{{ opt.key + '_DESC' | translate }}</span>
              </span>
              <svg
                class="mode-arrow"
                appIcon="chevron-right"
                width="18"
                height="18"
                stroke-width="2"
                aria-hidden="true"
              ></svg>
            </button>
          </li>
        }
      </ul>
      <div modal-footer>
        <button type="button" class="btn-ghost-neutral" (click)="modal.dismiss()">
          {{ 'COMMON.CANCEL' | translate }}
        </button>
      </div>
    </app-modal-shell>
  `,
  styleUrl: './plan-create-chooser.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanCreateChooserComponent {
  readonly chosen = output<PlanCreateMode>();
  readonly closed = output<void>();

  readonly options: ModeOption[] = [
    { mode: 'ai', icon: 'sparkles', key: 'PLANS.CHOOSE_AI' },
    { mode: 'manual', icon: 'edit', key: 'PLANS.CHOOSE_MANUAL' },
    { mode: 'text', icon: 'file', key: 'PLANS.CHOOSE_TEXT' },
  ];
}
