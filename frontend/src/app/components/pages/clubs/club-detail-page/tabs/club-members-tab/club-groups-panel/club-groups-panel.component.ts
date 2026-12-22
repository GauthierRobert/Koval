import { ChangeDetectionStrategy, Component, inject, Input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ClubGroup, ClubService } from '../../../../../../../services/club.service';

import { ConfirmDialogService } from '../../../../../../shared/confirm-dialog/confirm-dialog.service';
import { IconComponent } from '../../../../../../shared/icon/icon.component';

/** Training groups of a club: list with member counts, plus create/delete for admins. */
@Component({
  selector: 'app-club-groups-panel',
  standalone: true,
  imports: [IconComponent, CommonModule, FormsModule, TranslatePipe],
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
  readonly groups$ = this.clubService.groups$;

  readonly newGroupName = signal('');

  createGroup(): void {
    const name = this.newGroupName().trim();
    if (!name) return;
    this.clubService.createGroup(this.clubId, name).subscribe({
      next: () => this.newGroupName.set(''),
      error: () => undefined,
    });
  }

  /** Deleting a group also takes its members out of the sessions and chat reserved for it. */
  async deleteGroup(group: ClubGroup): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('CLUB_MEMBERS.DELETE_GROUP_TITLE', { group: group.name }),
      message: this.translate.instant('CLUB_MEMBERS.DELETE_GROUP_BODY'),
      danger: true,
    });
    if (!confirmed) return;
    this.clubService.deleteGroup(this.clubId, group.id).subscribe({ error: () => undefined });
  }
}
