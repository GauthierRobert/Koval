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
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, take } from 'rxjs';
import { ClubGroup, ClubService, GroupLinkedTraining } from '../../../services/club.service';
import { TrainingService } from '../../../services/training.service';
import { Training, SPORT_OPTIONS, SportFilter } from '../../../models/training.model';
import { User } from '../../../services/auth.service';
import { LoadErrorComponent } from '../load-error/load-error.component';
import { SaveErrorComponent } from '../save-error/save-error.component';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { AiPromptFormComponent } from './ai-prompt-form/ai-prompt-form.component';
import { TrainingSearchListComponent } from './training-search-list/training-search-list.component';
import { AthleteTagSelectorComponent } from './athlete-tag-selector/athlete-tag-selector.component';
import { ScheduleDateFieldComponent } from './schedule-date-field/schedule-date-field.component';
import { TrainingActionMode } from './training-action-mode.type';
import {
  athleteNames,
  canLinkTraining as canLinkTrainingFn,
  findMissingInput,
  getLoadingLabel,
  getModalTitle,
  getSessionSubtitle,
  getSubmitLabel,
  showMissingInput,
  sessionAvailableGroups as sessionAvailableGroupsFn,
  sessionShowNoGroupOption as sessionShowNoGroupOptionFn,
  toggleTagSelection,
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
import { toDateKey } from '../../../utils/date.utils';

export type { TrainingActionMode, TrainingActionVm };

@Component({
  selector: 'app-training-action-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    ModalShellComponent,
    LoadErrorComponent,
    SaveErrorComponent,
    AiPromptFormComponent,
    TrainingSearchListComponent,
    AthleteTagSelectorComponent,
    ScheduleDateFieldComponent,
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
  readonly tab = signal<'ai' | 'select'>('ai');
  readonly tabs = [
    { id: 'select', label: 'TRAINING_ACTION.TAB_SELECT_EXISTING' },
    { id: 'ai', label: 'TRAINING_ACTION.TAB_CREATE_WITH_AI' },
  ] as const;

  readonly prompt = signal('');
  selectedSport: SportFilter = 'CYCLING';
  selectedGroupId = '';
  readonly sportOptions = SPORT_OPTIONS;

  readonly selectedTrainingId = signal<string | null>(null);
  searchQuery = '';

  readonly selectedDate = signal('');
  readonly notes = signal('');
  readonly selectedAthleteIds = signal<string[]>([]);
  activeTags: Set<string> = new Set();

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
    this.tried()
      ? findMissingInput(this.mode, this.tab(), {
          prompt: this.prompt(),
          dateKey: this.selectedDate(),
          trainingId: this.selectedTrainingId(),
          athleteCount: this.selectedAthleteIds().length,
        })
      : null,
  );
  readonly unsaved = computed(() => !!this.prompt().trim() || !!this.notes().trim());
  readonly successMessage = signal('');

  /** Emits the club context each time the modal opens; null while closed. */
  private readonly openContext$ = new BehaviorSubject<OpenContext | null>(null);
  private readonly sport$ = new BehaviorSubject<SportFilter>('CYCLING');
  /** Zone system explicitly picked by the user; null falls back to the sport's default. */
  private readonly zoneOverride$ = new BehaviorSubject<string | null>(null);

  readonly vm$: Observable<TrainingActionVm> = createTrainingActionVm(
    this.openContext$,
    this.sport$,
    this.zoneOverride$,
  );

  get modalTitle(): string {
    return this.title || getModalTitle(this.mode, this.translate);
  }
  /** What the workout is for: the club session, or the athletes chosen before opening. */
  get modalSubtitle(): string {
    if (this.mode === 'session') return getSessionSubtitle(this.sessionInfo, this.translate);
    return this.showAthleteSelect ? '' : athleteNames(this.preselectedAthletes ?? []);
  }
  get submitLabel(): string {
    return getSubmitLabel(
      this.mode,
      this.tab(),
      { dateKey: this.selectedDate(), athleteCount: this.selectedAthleteIds().length },
      this.translate,
    );
  }
  get loadingLabel(): string {
    return getLoadingLabel(this.mode, this.tab(), this.translate);
  }

  get showDatePicker(): boolean {
    return this.mode !== 'session';
  }
  /** Only a club gives a list to choose from; elsewhere the athletes are given. */
  get showAthleteSelect(): boolean {
    return this.mode === 'group-assign' && !!this.clubId;
  }

  sessionAvailableGroups(vm: TrainingActionVm): ClubGroup[] {
    return sessionAvailableGroupsFn(
      this.mode,
      vm.groups,
      this.existingLinkedTrainings,
      this.sessionGroupId,
    );
  }

  get sessionShowNoGroupOption(): boolean {
    return sessionShowNoGroupOptionFn(this.mode, this.existingLinkedTrainings);
  }

  canLinkTraining(vm: TrainingActionVm): boolean {
    // Which groups are left is not known yet: neither "all linked" nor a form.
    if (vm.groupsPhase !== 'ready') return false;
    return canLinkTrainingFn(
      this.mode,
      vm.groups,
      this.existingLinkedTrainings,
      this.sessionGroupId,
    );
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && !this.isOpen) {
      this.openContext$.next(null);
      return;
    }
    if (changes['isOpen'] && this.isOpen) {
      this.resetState();
      // Most people schedule something they already built: open on the library, which says what to
      // do when it is empty. A club session without a library starts on AI creation instead.
      this.loadLibrary((list) => {
        if (list.length > 0 && this.tab() === 'ai' && !this.prompt()) this.tab.set('select');
      });

      if (this.preselectedDate) {
        this.selectedDate.set(this.preselectedDate);
      } else if (this.mode !== 'session') {
        // Scheduling always needs a date: start from today, one chip away from tomorrow.
        this.selectedDate.set(toDateKey(new Date()));
      }
      if (this.preselectedTrainingId) {
        this.selectedTrainingId.set(this.preselectedTrainingId);
        this.tab.set('select');
      }
      if (this.preselectedAthletes?.length) {
        this.selectedAthleteIds.set(this.preselectedAthletes.map((a) => a.id));
      }

      // Auto-select group when session belongs to a specific group
      if (this.sessionGroupId) {
        this.selectedGroupId = this.sessionGroupId;
      }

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

  selectTraining(t: Training): void {
    this.selectedTrainingId.update((id) => (id === t.id ? null : t.id));
  }

  /** Double-click or Enter on a workout: it is the one, whatever was selected. */
  chooseTraining(t: Training, vm: TrainingActionVm): void {
    this.selectedTrainingId.set(t.id);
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

  onSportChange(sport: SportFilter): void {
    this.selectedSport = sport;
    this.zoneOverride$.next(null);
    this.sport$.next(sport);
  }

  onZoneSystemChange(id: string): void {
    this.zoneOverride$.next(id);
  }

  toggleAthlete(id: string): void {
    this.selectedAthleteIds.update((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    );
  }

  toggleTag(tag: string, athletes: User[]): void {
    this.selectedAthleteIds.update((ids) =>
      toggleTagSelection(tag, this.activeTags, athletes, ids),
    );
  }

  submit(vm: TrainingActionVm): void {
    if (this.loading() || !this.canLinkTraining(vm)) return;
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
    this.prompt.set('');
    this.tried.set(false);
    this.tab.set('select');
    this.successMessage.set(this.translate.instant('TRAINING_ACTION.SUCCESS_TRAINING_CREATED'));
    this.loadLibrary((list) => {
      const created = list.filter((t) => !known.has(t.id));
      if (created.length !== 1) return;
      this.selectedTrainingId.set(created[0].id);
      this.searchQuery = '';
      this.successMessage.set(
        this.translate.instant('TRAINING_ACTION.SUCCESS_CREATED_SELECTED', {
          title: created[0].title,
        }),
      );
    });
  }

  private submitAi(vm: TrainingActionVm): void {
    const known = new Set(vm.trainings.map((t) => t.id));
    const onAiCreated = () => this.continueWithCreated(known);
    submitAiFlow(
      this.submitDeps,
      { ...this.submitCallbacks, onAiCreated },
      {
        prompt: this.prompt(),
        mode: this.mode,
        clubId: this.clubId,
        sessionId: this.sessionId,
        groupId: this.groupId,
        selectedGroupId: this.selectedGroupId,
        selectedSport: this.selectedSport,
        selectedZoneSystemId: vm.selectedZoneSystemId,
      },
    );
  }

  private submitSelect(): void {
    const selectedTrainingId = this.selectedTrainingId();
    if (!selectedTrainingId) return;
    submitSelectFlow(this.submitDeps, this.submitCallbacks, {
      mode: this.mode,
      clubId: this.clubId,
      groupId: this.groupId,
      sessionId: this.sessionId,
      selectedTrainingId,
      selectedGroupId: this.selectedGroupId,
      selectedDate: this.selectedDate(),
      notes: this.notes().trim(),
      preselectedAthleteIds: this.preselectedAthletes?.map((a) => a.id) ?? [],
      selectedAthleteIds: this.selectedAthleteIds(),
    });
  }

  private resetState(): void {
    this.tab.set(this.mode === 'session' ? 'ai' : 'select');
    this.prompt.set('');
    this.selectedSport = 'CYCLING';
    this.sport$.next('CYCLING');
    this.zoneOverride$.next(null);
    this.selectedGroupId = '';
    this.selectedTrainingId.set(null);
    this.searchQuery = '';
    this.selectedDate.set('');
    this.notes.set('');
    this.selectedAthleteIds.set([]);
    this.activeTags = new Set();
    this.loading.set(false);
    this.tried.set(false);
    this.failure.set(null);
    this.successMessage.set('');
  }
}
