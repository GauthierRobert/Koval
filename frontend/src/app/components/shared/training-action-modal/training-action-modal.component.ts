import {
  ChangeDetectionStrategy,
  Component,
  computed,
  EventEmitter,
  inject,
  Injector,
  Input,
  OnChanges,
  Output,
  signal,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, take } from 'rxjs';
import { ClubService, GroupLinkedTraining } from '../../../services/club.service';
import { TrainingService } from '../../../services/training.service';
import { Training } from '../../../models/training.model';
import { User } from '../../../services/auth.service';
import { LoadErrorComponent } from '../load-error/load-error.component';
import { SaveErrorComponent } from '../save-error/save-error.component';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { AiPromptFormComponent } from './ai-prompt-form/ai-prompt-form.component';
import { TrainingSelectPanelComponent } from './training-select-panel/training-select-panel.component';
import { TrainingActionMode } from './training-action-mode.type';
import {
  athleteNames,
  getLoadingLabel,
  getModalTitle,
  getSessionSubtitle,
  getSubmitLabel,
  sessionLinks,
  SessionLinks,
  showMissingInput,
} from './training-action-modal.helpers';
import {
  injectSubmitDeps,
  submitAi as submitAiFlow,
  submitSelect as submitSelectFlow,
  TrainingActionResult,
} from './training-action-modal.submit';
import {
  createTrainingActionVm,
  OpenContext,
  TrainingActionVm,
} from './training-action-modal.data';
import {
  TrainingActionForm,
  TrainingActionTab,
  TrainingActionTarget,
} from './training-action-form';
import { RovingRadiosDirective } from '../roving-radios/roving-radios.directive';

export type { TrainingActionMode, TrainingActionVm };

@Component({
  selector: 'app-training-action-modal',
  standalone: true,
  imports: [
    RovingRadiosDirective,
    CommonModule,
    TranslatePipe,
    ModalShellComponent,
    LoadErrorComponent,
    SaveErrorComponent,
    AiPromptFormComponent,
    TrainingSelectPanelComponent,
  ],
  templateUrl: './training-action-modal.component.html',
  styleUrl: './training-action-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingActionModalComponent implements OnChanges {
  @Input() isOpen = false;
  /** Says what the dialog is for when the mode's own title does not ("Replace the workout"). */
  @Input() title?: string;
  @Input() mode: TrainingActionMode = 'session';
  @Input() preselectedDate?: string;
  @Input() preselectedAthletes?: User[];
  @Input() clubId?: string;
  @Input() groupId?: string;
  @Input() sessionId?: string;
  @Input() sessionInfo: { scheduledAt?: string; sport?: string; clubGroupName?: string } | null =
    null;
  @Input() preselectedTrainingId?: string;
  @Input() existingLinkedTrainings: GroupLinkedTraining[] = [];
  @Input() sessionGroupId?: string;

  @Output() closed = new EventEmitter<void>();
  @Output() completed = new EventEmitter<TrainingActionResult>();

  private clubService = inject(ClubService);
  private trainingService = inject(TrainingService);
  private translate = inject(TranslateService);
  private readonly injector = inject(Injector);
  private readonly submitDeps = injectSubmitDeps();

  // The strip lists "Select existing" first (the common case)
  readonly tab = signal<TrainingActionTab>('ai');
  readonly tabs = [
    { id: 'select', label: 'TRAINING_ACTION.TAB_SELECT_EXISTING' },
    { id: 'ai', label: 'TRAINING_ACTION.TAB_CREATE_WITH_AI' },
  ] as const;

  readonly form = new TrainingActionForm();
  target: TrainingActionTarget = { mode: this.mode, athletes: [] };

  readonly loading = signal(false);
  /** Why the last try did not work: a request's error, or the reason in words. */
  readonly failure = signal<unknown>(null);
  readonly failureText = computed(() => {
    const failure = this.failure();
    return typeof failure === 'string' ? failure : null;
  });
  /** Confirming was tried once: from then on the dialog says what is missing. */
  readonly tried = signal(false);
  readonly missing = computed(() =>
    this.tried() ? this.form.missing(this.mode, this.tab()) : null,
  );
  readonly successMessage = signal('');

  /** Emits the club context each time the modal opens; null while closed. */
  private readonly openContext$ = new BehaviorSubject<OpenContext | null>(null);

  readonly vm$: Observable<TrainingActionVm> = createTrainingActionVm(
    this.openContext$,
    this.form.sport$,
    this.form.zoneOverride$,
  );

  get modalTitle(): string {
    return this.title || getModalTitle(this.mode, this.translate);
  }
  /** What the workout is for: the club session, or the athletes chosen before opening. */
  get modalSubtitle(): string {
    if (this.mode === 'session') return getSessionSubtitle(this.sessionInfo, this.translate);
    return this.mode === 'group-assign' && this.clubId
      ? ''
      : athleteNames(this.preselectedAthletes ?? []);
  }
  get submitLabel(): string {
    return getSubmitLabel(
      this.mode,
      this.tab(),
      { dateKey: this.form.date(), athleteCount: this.form.athleteIds().length },
      this.translate,
    );
  }
  get loadingLabel(): string {
    return getLoadingLabel(this.mode, this.tab(), this.translate);
  }

  /** The inputs as one object, renewed when one of them changes. */
  private readTarget(): TrainingActionTarget {
    return {
      mode: this.mode,
      clubId: this.clubId,
      groupId: this.groupId,
      sessionId: this.sessionId,
      sessionGroupId: this.sessionGroupId,
      date: this.preselectedDate,
      trainingId: this.preselectedTrainingId,
      athletes: this.preselectedAthletes ?? [],
    };
  }

  /** Which of the club's groups this session can still get a workout for. */
  links(vm: TrainingActionVm): SessionLinks {
    return sessionLinks(this.target, vm, this.existingLinkedTrainings);
  }

  ngOnChanges(changes: SimpleChanges): void {
    this.target = this.readTarget();
    if (changes['isOpen'] && !this.isOpen) {
      this.openContext$.next(null);
      return;
    }
    if (changes['isOpen'] && this.isOpen) {
      this.resetState();
      // Most people schedule something they already built: open on the library, which says what to
      // do when it is empty. A club session without a library starts on AI creation instead.
      this.loadLibrary((list) => {
        if (list.length > 0 && this.tab() === 'ai' && !this.form.prompt()) this.tab.set('select');
      });

      // Load club groups (AI tag selector) and, for group-assign, members
      if (this.clubId) {
        this.clubService.loadGroups(this.clubId);
        if (this.mode === 'group-assign') {
          this.clubService.loadAllMembers(this.clubId);
        }
      }
      this.openContext$.next({ clubId: this.clubId, mode: this.mode });
    }
  }

  setTab(tab: 'ai' | 'select'): void {
    this.tab.set(tab);
    this.tried.set(false);
    this.failure.set(null);
    this.successMessage.set('');
  }

  /** Double-click or Enter on a workout: it is the one, whatever was selected. */
  chooseTraining(t: Training, vm: TrainingActionVm): void {
    this.form.trainingId.set(t.id);
    this.submit(vm);
  }

  /** Loads the whole library (also "Try again"); what fails is said in the list itself. */
  loadLibrary(then: (list: Training[]) => void = () => undefined): void {
    this.trainingService
      .loadAllTrainings({ refresh: true })
      .pipe(take(1))
      .subscribe({ next: then, error: () => undefined });
  }

  retryGroups(): void {
    if (this.clubId) this.clubService.loadGroups(this.clubId);
  }

  submit(vm: TrainingActionVm): void {
    if (this.loading() || !this.links(vm).open) return;
    this.tried.set(true);
    if (this.missing()) return showMissingInput(this.injector);

    if (this.tab() === 'ai') {
      this.submitAi(vm);
    } else {
      this.submitSelect();
    }
  }

  private get submitCallbacks() {
    return {
      setLoading: (v: boolean) => this.loading.set(v),
      setError: (error: unknown) => this.failure.set(error),
      setSuccess: (msg: string) => this.successMessage.set(msg),
      emitCompleted: (p: TrainingActionResult) => this.completed.emit(p),
      close: () => this.closed.emit(),
    };
  }

  /** Goes on with the workout that was just generated: selected, ready to be planned. */
  private continueWithCreated(known: Set<string>): void {
    this.form.prompt.set('');
    this.tried.set(false);
    this.tab.set('select');
    this.successMessage.set(this.translate.instant('TRAINING_ACTION.SUCCESS_TRAINING_CREATED'));
    this.loadLibrary((list) => {
      const created = list.filter((t) => !known.has(t.id));
      if (created.length !== 1) return;
      this.form.trainingId.set(created[0].id);
      this.form.search.set('');
      this.successMessage.set(
        this.translate.instant('TRAINING_ACTION.SUCCESS_CREATED_SELECTED', {
          title: created[0].title,
        }),
      );
    });
  }

  private submitAi(vm: TrainingActionVm): void {
    const known = new Set(vm.trainings.map((t) => t.id));
    submitAiFlow(
      this.submitDeps,
      { ...this.submitCallbacks, onAiCreated: () => this.continueWithCreated(known) },
      this.form.aiInput(this.target, vm.selectedZoneSystemId),
    );
  }

  private submitSelect(): void {
    const trainingId = this.form.trainingId();
    if (!trainingId) return;
    submitSelectFlow(
      this.submitDeps,
      this.submitCallbacks,
      this.form.selectInput(this.target, trainingId),
    );
  }

  private resetState(): void {
    this.tab.set(this.mode === 'session' && !this.preselectedTrainingId ? 'ai' : 'select');
    this.form.reset(this.target);
    this.loading.set(false);
    this.tried.set(false);
    this.failure.set(null);
    this.successMessage.set('');
  }
}
