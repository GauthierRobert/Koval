import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { A11yModule } from '@angular/cdk/a11y';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ClubSummary,
  ClubService,
  ClubVisibility,
  CreateClubData,
} from '../../../../../services/club.service';
import { ModalShellComponent } from '../../../../shared/modal-shell/modal-shell.component';

/** Name, description, place and visibility of a new club. */
@Component({
  selector: 'app-create-club-modal',
  standalone: true,
  imports: [A11yModule, FormsModule, ModalShellComponent, TranslatePipe],
  templateUrl: './create-club-modal.component.html',
  styleUrl: './create-club-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateClubModalComponent {
  private readonly clubService = inject(ClubService);

  readonly closed = output<void>();
  readonly created = output<ClubSummary>();

  readonly saving = signal(false);
  form: Partial<CreateClubData> = { visibility: 'PUBLIC' };

  readonly visibilityOptions: Array<{ value: ClubVisibility; label: string; hint: string }> = [
    { value: 'PUBLIC', label: 'CLUBS_LIST.VIS_PUBLIC', hint: 'CLUBS_LIST.VISIBILITY_PUBLIC_HINT' },
    {
      value: 'PRIVATE',
      label: 'CLUBS_LIST.VIS_PRIVATE',
      hint: 'CLUBS_LIST.VISIBILITY_PRIVATE_HINT',
    },
  ];

  save(): void {
    if (!this.form.name?.trim() || this.saving()) return;
    this.saving.set(true);
    this.clubService.createClub(this.form as CreateClubData).subscribe({
      next: (club) => this.created.emit(club),
      error: () => this.saving.set(false),
    });
  }
}
