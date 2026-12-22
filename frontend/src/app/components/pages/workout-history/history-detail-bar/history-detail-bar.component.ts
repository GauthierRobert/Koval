import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SavedSession } from '../../../../services/history.service';
import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * Bar above an open activity when the list is not on screen (a phone, or the list hidden on a
 * desktop): back to the list, and the previous / next activity without going through it.
 */
@Component({
  selector: 'app-history-detail-bar',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  template: `
    <button
      type="button"
      class="btn-ghost-neutral bar__list"
      data-testid="history-show-list"
      (click)="showList.emit()"
    >
      <svg
        [appIcon]="mobile() ? 'chevron-left' : 'list'"
        width="16"
        height="16"
        aria-hidden="true"
      ></svg>
      {{ 'WORKOUT_HISTORY.SIDEBAR_TITLE' | translate }}
    </button>
    @let n = neighbours();
    @if (n.older || n.newer) {
      <div class="bar__nav">
        <button
          type="button"
          class="btn-ghost-neutral bar__step"
          [disabled]="!n.older"
          [title]="n.older?.title ?? ''"
          [attr.aria-label]="'WORKOUT_HISTORY.PREVIOUS_ACTIVITY' | translate"
          (click)="n.older && open.emit(n.older.id)"
        >
          <svg appIcon="arrow-left" width="16" height="16" aria-hidden="true"></svg>
        </button>
        <button
          type="button"
          class="btn-ghost-neutral bar__step"
          [disabled]="!n.newer"
          [title]="n.newer?.title ?? ''"
          [attr.aria-label]="'WORKOUT_HISTORY.NEXT_ACTIVITY' | translate"
          (click)="n.newer && open.emit(n.newer.id)"
        >
          <svg appIcon="arrow-right" width="16" height="16" aria-hidden="true"></svg>
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-sm);
      padding: var(--page-padding) var(--page-padding) 0;
    }

    .bar__list {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      padding-left: var(--space-sm);
    }

    .bar__nav {
      display: flex;
      gap: var(--space-xs);
    }

    .bar__step {
      display: grid;
      place-items: center;
      width: 40px;
      min-height: 36px;
      padding: 0;
    }

    @media (max-width: 768px) {
      .bar__list,
      .bar__step {
        min-height: 44px;
      }

      .bar__step {
        width: 44px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryDetailBarComponent {
  /** The loaded activities, newest first. */
  readonly sessions = input<SavedSession[]>([]);
  readonly selectedId = input.required<string>();
  readonly mobile = input(false);

  readonly showList = output<void>();
  readonly open = output<string>();

  readonly neighbours = computed(() => {
    const all = this.sessions();
    const i = all.findIndex((s) => s.id === this.selectedId());
    return i < 0
      ? { older: null, newer: null }
      : { older: all[i + 1] ?? null, newer: all[i - 1] ?? null };
  });
}
