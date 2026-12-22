import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { User } from '../../../../services/auth.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { CoachAvatarComponent } from '../../coach-dashboard/coach-avatar/coach-avatar.component';

/** Picks several athletes of the roster at once and adds them to a group. */
@Component({
  selector: 'app-group-athletes-modal',
  standalone: true,
  imports: [CoachAvatarComponent, IconComponent, ModalShellComponent, TranslatePipe],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      data-testid="group-athletes-modal"
      [title]="'GROUP_MANAGEMENT.ADD_ATHLETES' | translate"
      [subtitle]="groupName()"
      [dismissible]="!saving()"
      (closed)="closed.emit()"
    >
      <div
        class="list"
        role="group"
        [attr.aria-label]="'GROUP_MANAGEMENT.ADD_ATHLETES' | translate"
      >
        @for (athlete of candidates(); track athlete.id) {
          @let on = picked().has(athlete.id);
          <button
            type="button"
            class="modal-option option"
            [attr.aria-pressed]="on"
            [disabled]="!on && isFull()"
            (click)="toggle(athlete.id)"
          >
            <app-coach-avatar [name]="athlete.displayName" [picture]="athlete.profilePicture" />
            <span class="name">{{ athlete.displayName || athlete.alias }}</span>
            @if (on) {
              <svg
                appIcon="check"
                width="16"
                height="16"
                stroke-width="2.5"
                aria-hidden="true"
              ></svg>
            }
          </button>
        }
      </div>
      <div modal-footer>
        <button
          type="button"
          class="btn-ghost-neutral"
          [disabled]="saving()"
          (click)="modal.dismiss()"
        >
          {{ 'COMMON.CANCEL' | translate }}
        </button>
        <button
          type="button"
          class="btn-primary"
          data-testid="group-athletes-submit"
          [disabled]="picked().size === 0 || saving()"
          (click)="submit()"
        >
          @if (saving()) {
            <span class="btn-spinner" aria-hidden="true"></span>
          }
          {{
            (picked().size > 1 ? 'GROUP_MANAGEMENT.ADD_N' : 'GROUP_MANAGEMENT.ADD')
              | translate: { count: picked().size }
          }}
        </button>
      </div>
    </app-modal-shell>
  `,
  styles: `
    .list {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
    }
    .option {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
    }
    .name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-align: left;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupAthletesModalComponent {
  readonly groupName = input('');
  /** Athletes of the roster who are not in the group yet. */
  readonly candidates = input.required<User[]>();
  /** Places left in the group; null without a limit. */
  readonly placesLeft = input<number | null>(null);
  readonly saving = input(false);

  readonly closed = output<void>();
  readonly add = output<User[]>();

  readonly picked = signal<ReadonlySet<string>>(new Set());
  readonly isFull = computed(() => {
    const places = this.placesLeft();
    return places !== null && this.picked().size >= places;
  });

  toggle(id: string): void {
    const next = new Set(this.picked());
    if (!next.delete(id)) next.add(id);
    this.picked.set(next);
  }

  submit(): void {
    this.add.emit(this.candidates().filter((a) => this.picked().has(a.id)));
  }
}
