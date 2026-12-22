import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { A11yModule } from '@angular/cdk/a11y';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ClubSummary,
  ClubService,
  ClubVisibility,
  CreateClubData,
} from '../../../../../services/club.service';
import { focusFirstInvalid } from '../../../../../utils/focus-invalid.util';
import { ModalShellComponent } from '../../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../../shared/save-error/save-error.component';

/** Name, description, place and visibility of a new club. */
@Component({
  selector: 'app-create-club-modal',
  standalone: true,
  imports: [A11yModule, FormsModule, ModalShellComponent, SaveErrorComponent, TranslatePipe],
  templateUrl: './create-club-modal.component.html',
  styleUrl: './create-club-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateClubModalComponent {
  private readonly clubService = inject(ClubService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly closed = output<void>();
  readonly created = output<ClubSummary>();

  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);
  readonly nameMissing = signal(false);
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
    if (this.saving()) return;
    const name = this.form.name?.trim();
    this.nameMissing.set(!name);
    if (!name) {
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    this.clubService.createClub({ ...this.form, name } as CreateClubData).subscribe({
      next: (club) => this.created.emit(club),
      error: (err: unknown) => {
        this.saving.set(false);
        this.saveError.set(err);
      },
    });
  }
}
