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
import { Race, RaceService } from '../../../../services/race.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import {
  buildEditFormFromRace,
  DISTANCE_PRESETS_BY_SPORT,
  getGpxDisciplines,
} from '../races-page.utils';

type LegField = 'swimDistanceM' | 'bikeDistanceM' | 'runDistanceM';

const LEGS: Record<string, { field: LegField; label: string }> = {
  swim: { field: 'swimDistanceM', label: 'RACES.EDIT_FIELD_SWIM' },
  bike: { field: 'bikeDistanceM', label: 'RACES.EDIT_FIELD_BIKE' },
  run: { field: 'runDistanceM', label: 'RACES.EDIT_FIELD_RUN' },
};

/** Edit a race the user created. Saves through the API and hands back the updated race. */
@Component({
  selector: 'app-race-edit-modal',
  standalone: true,
  imports: [FormsModule, TranslatePipe, ModalShellComponent],
  templateUrl: './race-edit-modal.component.html',
  styleUrl: './race-edit-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceEditModalComponent implements OnInit {
  private readonly raceService = inject(RaceService);
  private readonly destroyRef = inject(DestroyRef);

  readonly race = input.required<Race>();
  /** Set when AI completion failed right after creation: explains why the form is open. */
  readonly needsDetails = input(false);
  readonly saved = output<Race>();
  /** The race was filled in by AI completion (already persisted); the form stays open to review. */
  readonly completed = output<Race>();
  readonly closed = output<void>();

  readonly sports = ['CYCLING', 'RUNNING', 'SWIMMING', 'TRIATHLON', 'OTHER'];
  readonly presetsBySport = DISTANCE_PRESETS_BY_SPORT;
  readonly saving = signal(false);
  readonly completing = signal(false);
  readonly completeFailed = signal(false);
  form: Partial<Race> = {};

  /** Only the disciplines of the chosen sport; all three when it is not a known one. */
  legs(): { field: LegField; label: string }[] {
    const sport = this.form.sport?.toUpperCase();
    return !sport || sport === 'OTHER'
      ? Object.values(LEGS)
      : getGpxDisciplines({ sport } as Race).map((d) => LEGS[d]);
  }

  ngOnInit(): void {
    this.form = buildEditFormFromRace(this.race());
  }

  /** Looks the race up (web search, then model knowledge) and fills the form with what it finds. */
  aiComplete(): void {
    if (this.completing() || this.saving()) return;
    this.completing.set(true);
    this.completeFailed.set(false);
    this.raceService
      .aiComplete(this.race().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (race) => {
          this.completing.set(false);
          // Keep a title the user may have just typed; take everything else from the lookup.
          this.form = { ...buildEditFormFromRace(race), title: this.form.title || race.title };
          this.completed.emit(race);
        },
        error: () => {
          this.completing.set(false);
          this.completeFailed.set(true);
        },
      });
  }

  save(): void {
    if (this.saving() || !this.form.title?.trim()) return;
    this.saving.set(true);
    const payload = { ...this.form, distanceCategory: this.form.distanceCategory || undefined };
    this.raceService
      .updateRace(this.race().id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.saved.emit(updated);
        },
        error: () => this.saving.set(false),
      });
  }
}
