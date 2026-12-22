import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, map, of, switchMap } from 'rxjs';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { failureMessage } from '../../../../utils/failure-message.util';
import { Race, RaceService } from '../../../../services/race.service';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';

export interface RaceCreated {
  race: Race;
  /** True when auto-complete failed: the race still needs its sport, date and distances. */
  needsDetails: boolean;
}

/** Adds a race to the catalog from its name; Koval fills in the rest (date, place, distances). */
@Component({
  selector: 'app-race-create-modal',
  standalone: true,
  imports: [FormsModule, TranslatePipe, ModalShellComponent, SaveErrorComponent],
  templateUrl: './race-create-modal.component.html',
  styleUrl: './race-create-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceCreateModalComponent implements OnInit {
  private readonly raceService = inject(RaceService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);

  private readonly nameField = viewChild<ElementRef<HTMLElement>>('nameField');

  readonly prefill = input('');
  readonly created = output<RaceCreated>();
  readonly closed = output<void>();

  readonly working = signal(false);
  readonly nameMissing = signal(false);
  readonly saveError = signal<unknown>(null);
  title = '';

  ngOnInit(): void {
    this.title = this.prefill();
  }

  submit(): void {
    if (this.working()) return;
    const title = this.title.trim();
    this.nameMissing.set(!title);
    if (!title) {
      this.nameField()?.nativeElement.focus();
      return;
    }
    this.saveError.set(null);
    this.working.set(true);
    this.raceService
      .createRace(title)
      .pipe(
        switchMap((race) =>
          this.raceService.aiComplete(race.id).pipe(
            map((completed): RaceCreated => ({ race: completed, needsDetails: false })),
            catchError((error: unknown) => {
              // The race exists: the edit dialog that opens now says what is still to fill in.
              this.toasts.dismissMessage(failureMessage(error, this.translate));
              return of<RaceCreated>({ race, needsDetails: true });
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          this.working.set(false);
          this.created.emit(result);
        },
        error: (error: unknown) => {
          this.working.set(false);
          this.saveError.set(error);
        },
      });
  }
}
