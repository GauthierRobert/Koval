import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { AsyncPipe, DatePipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { RaceGoal, RaceGoalService } from '../../../../services/race-goal.service';
import { Race } from '../../../../services/race.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../utils/locale.util';
import { GOAL_PRIORITIES, GOAL_SPORTS, parseGoalDate, sportIcon } from '../goal-utils';
import { GoalRaceSearchComponent } from './goal-race-search/goal-race-search.component';

/**
 * Two-step goal form: pick a race from the catalog (or enter one by hand), then set priority, target
 * and notes.
 */
@Component({
  selector: 'app-goal-form-modal',
  standalone: true,
  imports: [
    AsyncPipe,
    DatePipe,
    FormsModule,
    NgTemplateOutlet,
    TranslatePipe,
    ModalShellComponent,
    SportIconComponent,
    GoalRaceSearchComponent,
  ],
  templateUrl: './goal-form-modal.component.html',
  styleUrl: './goal-form-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalFormModalComponent implements OnInit {
  private readonly raceGoalService = inject(RaceGoalService);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly injector = inject(Injector);
  private readonly search = viewChild(GoalRaceSearchComponent);
  private readonly detailsForm = viewChild<ElementRef<HTMLElement>>('detailsForm');

  readonly goal = input<RaceGoal | null>(null);
  readonly race = input<Race | null>(null);
  /** Another race is already the main goal: a new one starts as a target race. */
  readonly hasMainGoal = input(false);
  /** A goal the athlete can now act on: just created, or just given its date. */
  readonly saved = output<RaceGoal>();
  readonly closed = output<void>();

  readonly sports = GOAL_SPORTS;
  readonly priorities = GOAL_PRIORITIES;
  readonly locale = uiLocale();
  readonly sportIcon = sportIcon;
  readonly parseDate = parseGoalDate;

  readonly step = signal<'search' | 'details'>('search');
  readonly selectedRace = signal<Race | null>(null);
  readonly isEditing = computed(() => !!this.goal());
  readonly saving$ = new BehaviorSubject(false);

  form: Partial<RaceGoal> = { sport: 'CYCLING', priority: 'A' };
  query = '';

  ngOnInit(): void {
    const goal = this.goal();
    if (goal) {
      this.form = { ...goal };
      this.selectedRace.set(goal.race ?? null);
      this.step.set('details');
      return;
    }
    if (this.hasMainGoal()) this.form.priority = 'B';
    if (this.race()) this.selectRace(this.race()!, false);
  }

  readonly titleKey = computed(() => {
    if (this.isEditing()) return 'GOALS.MODAL_EDIT_TITLE';
    return this.step() === 'search'
      ? 'GOALS.MODAL_FIND_RACE_TITLE'
      : 'GOALS.MODAL_GOAL_DETAILS_TITLE';
  });

  selectRace(race: Race, moveFocus = true): void {
    this.selectedRace.set(race);
    this.form = {
      ...this.form,
      raceId: race.id,
      title: race.title,
      sport: (GOAL_SPORTS as string[]).includes(race.sport)
        ? (race.sport as RaceGoal['sport'])
        : 'OTHER',
      location: race.location ?? this.form.location,
      distance: race.distance ?? this.form.distance,
    };
    this.step.set('details');
    if (moveFocus) this.focusDetails();
  }

  /** No catalog race: the goal keeps what was typed as its name, and its own date. */
  enterManually(): void {
    this.selectedRace.set(null);
    this.form = { ...this.form, raceId: undefined, title: this.query.trim() || this.form.title };
    this.step.set('details');
    this.focusDetails();
  }

  /** The pressed button is gone: keep focus inside the dialog, on the new step. */
  private focusDetails(): void {
    afterNextRender(() => this.detailsForm()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  backToSearch(): void {
    this.step.set('search');
    afterNextRender(() => this.search()?.focus(), { injector: this.injector });
  }

  save(): void {
    if (!this.form.title?.trim() || this.saving$.value) return;
    this.saving$.next(true);
    const goal = this.goal();
    // A cleared date input yields '': send null so the backend stores no date.
    const payload: Partial<RaceGoal> = { ...this.form, targetDate: this.form.targetDate || null };
    const request$ = goal
      ? this.raceGoalService.updateGoal(goal.id, payload)
      : this.raceGoalService.createGoal(payload);
    request$.subscribe({
      next: (saved) => {
        this.saving$.next(false);
        // A new goal, or one that just got its date, has a next step to show.
        const dated = !!goal && !goal.targetDate && !goal.race?.scheduledDate && saved.targetDate;
        if (!goal || dated) this.saved.emit(saved);
        else this.closed.emit();
      },
      error: () => this.saving$.next(false),
    });
  }

  async remove(): Promise<void> {
    const goal = this.goal();
    if (!goal) return;
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('GOALS.DELETE_CONFIRM', { title: goal.title }),
      danger: true,
    });
    if (!confirmed) return;
    this.raceGoalService.deleteGoal(goal.id);
    this.closed.emit();
  }
}
