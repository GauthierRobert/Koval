import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { User } from '../../../../services/auth.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { CoachAvatarComponent } from '../../coach-dashboard/coach-avatar/coach-avatar.component';

/** Picks several athletes of the roster at once and adds them to a group. */
@Component({
  selector: 'app-group-athletes-modal',
  standalone: true,
  imports: [
    CoachAvatarComponent,
    IconComponent,
    ModalShellComponent,
    SaveErrorComponent,
    TranslatePipe,
  ],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      data-testid="group-athletes-modal"
      [title]="'GROUP_MANAGEMENT.ADD_ATHLETES' | translate"
      [subtitle]="groupName()"
      [dismissible]="!saving()"
      [unsaved]="picked().size > 0"
      (closed)="closed.emit()"
    >
      <div class="modal-stack">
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
        @if (placesLeft() !== null && isFull()) {
          <p class="modal-hint" role="status">{{ 'GROUP_MANAGEMENT.FULL_HINT' | translate }}</p>
        }
        @if (attempted() && picked().size === 0) {
          <p class="modal-error" role="alert">{{ 'GROUP_MANAGEMENT.ERR_PICK' | translate }}</p>
        }
        <app-save-error [error]="saveError()" />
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
          [disabled]="saving()"
          (click)="submit()"
        >
          @if (saving()) {
            <span class="btn-spinner" aria-hidden="true"></span>
          }
          {{
            (picked().size > 1
              ? 'GROUP_MANAGEMENT.ADD_N'
              : picked().size === 1
                ? 'GROUP_MANAGEMENT.ADD_ONE'
                : 'GROUP_MANAGEMENT.ADD_ATHLETES'
            ) | translate: { count: picked().size }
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
  readonly saveError = input<unknown>(null);

  readonly closed = output<void>();
  readonly add = output<User[]>();

  private readonly pickedIds = signal<ReadonlySet<string>>(new Set());
  /** After a partial failure, those who did get in are no longer candidates. */
  readonly picked = computed<ReadonlySet<string>>(
    () =>
      new Set(
        this.candidates()
          .filter((a) => this.pickedIds().has(a.id))
          .map((a) => a.id),
      ),
  );
  readonly attempted = signal(false);
  readonly isFull = computed(() => {
    const places = this.placesLeft();
    return places !== null && this.picked().size >= places;
  });

  toggle(id: string): void {
    const next = new Set(this.picked());
    if (!next.delete(id)) next.add(id);
    this.pickedIds.set(next);
  }

  submit(): void {
    if (this.saving()) return;
    const athletes = this.candidates().filter((a) => this.picked().has(a.id));
    this.attempted.set(true);
    if (athletes.length > 0) this.add.emit(athletes);
  }
}
