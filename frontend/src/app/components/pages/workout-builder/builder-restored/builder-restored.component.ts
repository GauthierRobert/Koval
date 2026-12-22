import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { DayTimePipe } from '../../../shared/format/when.pipes';
import { IconComponent } from '../../../shared/icon/icon.component';

/** Says that unsaved work was brought back, and lets the user go without it. */
@Component({
  selector: 'app-builder-restored',
  standalone: true,
  imports: [DayTimePipe, IconComponent, TranslatePipe],
  template: `
    <aside class="ui-callout" data-testid="builder-restored">
      <svg appIcon="clock" width="18" height="18" stroke-width="2" aria-hidden="true"></svg>
      <div class="ui-callout__body">
        <p class="ui-callout__title">{{ 'WORKOUT_BUILDER.RESTORED_TITLE' | translate }}</p>
        <p>{{ 'WORKOUT_BUILDER.RESTORED_HINT' | translate: { date: (date() | dayTime) } }}</p>
      </div>
      <div class="ui-callout__actions">
        <button type="button" class="btn-ghost-neutral" (click)="discard()">
          {{
            (editing() ? 'WORKOUT_BUILDER.RESTORED_DISCARD' : 'WORKOUT_BUILDER.RESTORED_RESTART')
              | translate
          }}
        </button>
        <button type="button" class="btn-ghost-neutral" (click)="kept.emit()">
          {{ 'WORKOUT_BUILDER.RESTORED_KEEP' | translate }}
        </button>
      </div>
    </aside>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderRestoredComponent {
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly translate = inject(TranslateService);

  readonly at = input.required<number>();
  protected readonly date = computed(() => new Date(this.at()));
  readonly editing = input(false);
  readonly kept = output<void>();
  readonly discarded = output<void>();

  async discard(): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('COMMON.DISCARD_TITLE'),
      message: this.translate.instant(
        this.editing() ? 'WORKOUT_BUILDER.DISCARD_EDIT' : 'WORKOUT_BUILDER.DISCARD_NEW',
      ),
      confirmLabel: this.translate.instant('COMMON.DISCARD'),
      danger: true,
    });
    if (confirmed) this.discarded.emit();
  }
}
