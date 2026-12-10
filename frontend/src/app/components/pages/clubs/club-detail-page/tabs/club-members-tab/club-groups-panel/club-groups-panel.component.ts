import { ChangeDetectionStrategy, Component, inject, Input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubService } from '../../../../../../../services/club.service';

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

  deleteGroup(groupId: string): void {
    this.clubService.deleteGroup(this.clubId, groupId).subscribe({ error: () => undefined });
  }
}
