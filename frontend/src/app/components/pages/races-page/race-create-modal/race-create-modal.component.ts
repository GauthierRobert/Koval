import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, map, of, switchMap } from 'rxjs';
import { Race, RaceService } from '../../../../services/race.service';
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
  imports: [FormsModule, TranslatePipe, ModalShellComponent],
  templateUrl: './race-create-modal.component.html',
  styleUrl: './race-create-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceCreateModalComponent implements OnInit {
  private readonly raceService = inject(RaceService);
  private readonly destroyRef = inject(DestroyRef);

  readonly prefill = input('');
  readonly created = output<RaceCreated>();
  readonly closed = output<void>();

  readonly working = signal(false);
  title = '';

  ngOnInit(): void {
    this.title = this.prefill();
  }

  submit(): void {
    const title = this.title.trim();
    if (!title || this.working()) return;
    this.working.set(true);
    this.raceService
      .createRace(title)
      .pipe(
        switchMap((race) =>
          this.raceService.aiComplete(race.id).pipe(
            map((completed): RaceCreated => ({ race: completed, needsDetails: false })),
            catchError(() => of<RaceCreated>({ race, needsDetails: true })),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          this.working.set(false);
          this.created.emit(result);
        },
        error: () => this.working.set(false),
      });
  }
}
