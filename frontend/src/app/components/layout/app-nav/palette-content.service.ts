import { HttpContext } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, map } from 'rxjs';
import { pageShowsFailure } from '../../../interceptors/error.interceptor';
import { AuthService, User } from '../../../services/auth.service';
import { CoachService } from '../../../services/coach.service';
import { TrainingService } from '../../../services/training.service';
import { NavIconName } from './nav-config';

/** Something of the user's own (a workout, an athlete) the search can open. */
export interface PaletteContent {
  id: string;
  label: string;
  hintKey: string;
  icon: NavIconName;
  commands: string[];
  queryParams?: Record<string, string>;
}

/**
 * What the search finds besides pages: the workouts of the library and a coach's athletes. Asked
 * for when somebody starts to type, not when the app starts; a failure only means fewer results.
 */
@Injectable({ providedIn: 'root' })
export class PaletteContentService {
  private readonly trainings = inject(TrainingService);
  private readonly coach = inject(CoachService);
  private readonly auth = inject(AuthService);

  private readonly library = toSignal(this.trainings.trainings$, { initialValue: [] });
  private readonly isCoach = toSignal(this.auth.isCoach$, { initialValue: false });
  private readonly athletes = signal<User[]>([]);
  private asked = false;

  readonly entries = computed<PaletteContent[]>(() => [
    ...this.athletes().map<PaletteContent>((athlete) => ({
      id: 'athlete:' + athlete.id,
      label: athlete.displayName || athlete.alias || '',
      hintKey: 'NAV.ATHLETES',
      icon: 'whistle',
      commands: ['/coach'],
      queryParams: { athleteId: athlete.id },
    })),
    ...this.library().map<PaletteContent>((training) => ({
      id: 'training:' + training.id,
      label: training.title,
      hintKey: 'NAV.WORKOUTS',
      icon: 'workout',
      commands: ['/trainings', training.id],
    })),
  ]);

  constructor() {
    // Another account: nothing of the previous one may show up.
    this.auth.user$
      .pipe(
        map((user) => user?.id),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.asked = false;
        this.athletes.set([]);
      });
  }

  load(): void {
    if (this.asked) return;
    this.asked = true;
    const failed = { error: () => (this.asked = false) };
    this.trainings.loadAllTrainings({ silent: true }).subscribe(failed);
    if (!this.isCoach()) return;
    const context: HttpContext = pageShowsFailure();
    this.coach
      .getAthletes(context)
      .subscribe({ next: (athletes) => this.athletes.set(athletes), ...failed });
  }
}
