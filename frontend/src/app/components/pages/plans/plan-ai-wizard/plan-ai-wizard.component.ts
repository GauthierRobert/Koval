import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs/operators';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { IconComponent } from '../../../shared/icon/icon.component';
import { PlanGenerationService } from '../../../../services/plan-generation.service';
import { goalDate, RaceGoal, RaceGoalService } from '../../../../services/race-goal.service';
import { PlanGenerationResponse } from '../../../../models/plan-generation.model';
import { toDateKey } from '../../../../utils/date.utils';
import {
  defaultAnswers,
  goalAnswers,
  PlanAiAnswers,
  PlanAiStep,
  stepErrors,
  SPORTS,
  stepsFor,
  toRequest,
  weeksUntilRace,
} from './plan-ai.model';
import { AiGoalStepComponent } from './steps/ai-goal-step.component';
import { AiRaceStepComponent } from './steps/ai-race-step.component';
import { AiScheduleStepComponent } from './steps/ai-schedule-step.component';
import { AiAthleteStepComponent } from './steps/ai-athlete-step.component';
import { AiReviewStepComponent } from './steps/ai-review-step.component';

/**
 * "Generate a plan with AI": a short questionnaire (goal, race, schedule, athlete, review), then one
 * AI call. The generated text is handed back to the page, which opens it in the plan-from-text
 * dialog for review; nothing is created here.
 */
@Component({
  selector: 'app-plan-ai-wizard',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    ModalShellComponent,
    IconComponent,
    AiGoalStepComponent,
    AiRaceStepComponent,
    AiScheduleStepComponent,
    AiAthleteStepComponent,
    AiReviewStepComponent,
  ],
  templateUrl: './plan-ai-wizard.component.html',
  styleUrl: './plan-ai-wizard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanAiWizardComponent implements OnInit {
  private generation = inject(PlanGenerationService);
  private translate = inject(TranslateService);

  /** Goal to prepare: answers the first questions and links the plan to it. */
  readonly goal = input<RaceGoal | null>(null);
  readonly closed = output<void>();
  readonly generated = output<PlanGenerationResponse>();

  readonly today = toDateKey(new Date());
  readonly answers = signal<PlanAiAnswers>(defaultAnswers(new Date()));
  readonly steps = computed(() => stepsFor(this.answers()));
  readonly stepIndex = signal(0);
  readonly step = computed<PlanAiStep>(() => this.steps()[this.stepIndex()]);
  readonly errors = computed(() => stepErrors(this.step(), this.answers()));
  readonly raceOutside = computed(() =>
    stepErrors('schedule', this.answers()).includes('PLAN_AI.ERR_RACE_OUTSIDE'),
  );
  /** Continue was pressed on an incomplete step: show what is missing. */
  readonly attempted = signal(false);
  readonly generating = signal(false);

  /** Upcoming goals with a date, offered as races. */
  readonly goals$ = inject(RaceGoalService).goals$.pipe(
    map((goals) => goals.filter((g) => (goalDate(g) ?? '') >= this.today)),
  );

  ngOnInit(): void {
    const goal = this.goal();
    if (!goal) return;
    const sport = SPORTS.find((s) => s === goal.sport) ?? null;
    this.patch({ sport, goalType: 'RACE', ...goalAnswers(goal, this.today) });
    // The first step is answered, unless the goal has no sport the plan can use.
    if (sport) this.goTo('race');
  }

  /** Keeps a race plan ending on race week whenever the race or the start moves. */
  patch(change: Partial<PlanAiAnswers>): void {
    this.answers.update((a) => {
      const next = { ...a, ...change };
      const raceMoved = 'raceDate' in change || 'startDate' in change || 'goalType' in change;
      if (raceMoved && next.goalType === 'RACE' && next.raceDate && next.startDate) {
        next.durationWeeks = Math.min(52, weeksUntilRace(next.startDate, next.raceDate));
      }
      return next;
    });
  }

  next(): void {
    if (this.errors().length) {
      this.attempted.set(true);
      return;
    }
    this.attempted.set(false);
    if (this.step() === 'review') {
      this.generate();
    } else {
      this.stepIndex.update((i) => i + 1);
    }
  }

  back(): void {
    this.attempted.set(false);
    this.stepIndex.update((i) => Math.max(0, i - 1));
  }

  goTo(step: PlanAiStep): void {
    this.attempted.set(false);
    this.stepIndex.set(Math.max(0, this.steps().indexOf(step)));
  }

  private generate(): void {
    this.generating.set(true);
    const lang = this.translate.getCurrentLang() || 'en';
    this.generation.generate(toRequest(this.answers(), lang)).subscribe({
      next: (res) => {
        this.generating.set(false);
        this.generated.emit(res);
      },
      // The error interceptor shows the toast; the answers stay so the athlete can retry.
      error: () => this.generating.set(false),
    });
  }
}
