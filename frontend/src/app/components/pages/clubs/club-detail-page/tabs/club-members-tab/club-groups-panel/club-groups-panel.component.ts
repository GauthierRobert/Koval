import { ChangeDetectionStrategy, Component, inject, Input, signal } from '@angular/core';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ClubGroup, ClubService } from '../../../../../../../services/club.service';
import { ErrorToastService } from '../../../../../../../services/error-toast.service';

import { ConfirmDialogService } from '../../../../../../shared/confirm-dialog/confirm-dialog.service';
import { LoadErrorComponent } from '../../../../../../shared/load-error/load-error.component';
import { IconComponent } from '../../../../../../shared/icon/icon.component';

/** Training groups of a club: list with member counts, plus create/delete for admins. */
@Component({
  selector: 'app-club-groups-panel',
  standalone: true,
  imports: [IconComponent, CommonModule, FormsModule, LoadErrorComponent, TranslatePipe],
  templateUrl: './club-groups-panel.component.html',
  styleUrl: './club-groups-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubGroupsPanelComponent {
  @Input({ required: true }) clubId!: string;
  /** Admins and the owner can create and delete groups; coaches only see them. */
  @Input() canEdit = false;

  private clubService = inject(ClubService);
  private confirmDialog = inject(ConfirmDialogService);
  private translate = inject(TranslateService);
  private toasts = inject(ErrorToastService);
  private announcer = inject(LiveAnnouncer);
  readonly groups$ = this.clubService.groups$;
  readonly phase$ = this.clubService.groupsPhase$;

  readonly newGroupName = signal('');
  readonly creating = signal(false);
  /** What is wrong with the name typed (a translation key). */
  readonly nameProblem = signal<string | null>(null);

  load(): void {
    this.clubService.loadGroups(this.clubId);
  }

  editName(name: string): void {
    this.newGroupName.set(name);
    this.nameProblem.set(null);
  }

  createGroup(existing: ClubGroup[], input: HTMLInputElement): void {
    if (this.creating()) return;
    const name = this.newGroupName().trim();
    const taken = existing.some((g) => g.name.toLowerCase() === name.toLowerCase());
    if (!name || taken) {
      this.nameProblem.set(
        name ? 'CLUB_MEMBERS.GROUP_NAME_TAKEN' : 'CLUB_MEMBERS.GROUP_NAME_REQUIRED',
      );
      input.focus();
      return;
    }
    this.creating.set(true);
    this.clubService.createGroup(this.clubId, name).subscribe({
      next: () => {
        this.creating.set(false);
        this.newGroupName.set('');
        void this.announcer.announce(
          this.translate.instant('CLUB_MEMBERS.GROUP_CREATED_SAID', { group: name }),
        );
      },
      // The toast says why; the name stays typed.
      error: () => this.creating.set(false),
    });
  }

  /** Deleting a group also takes its members out of the sessions and chat reserved for it. */
  async deleteGroup(group: ClubGroup): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('CLUB_MEMBERS.DELETE_GROUP_TITLE', { group: group.name }),
      message: this.translate.instant('CLUB_MEMBERS.DELETE_GROUP_BODY'),
      confirmLabel: this.translate.instant('CLUB_MEMBERS.DELETE_GROUP_BTN'),
      danger: true,
    });
    if (!confirmed) return;
    this.clubService.deleteGroup(this.clubId, group.id).subscribe({
      next: () =>
        this.toasts.show(
          this.translate.instant('CLUB_MEMBERS.GROUP_DELETED_TOAST', { group: group.name }),
          'success',
        ),
      error: () => undefined,
    });
  }
}
