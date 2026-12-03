import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  inject,
  Input,
  NgZone,
  OnChanges,
  Output,
  SimpleChanges,
  HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { A11yModule } from '@angular/cdk/a11y';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  map,
  Observable,
  of,
  startWith,
  switchMap,
  take,
} from 'rxjs';
import { AIActionService } from '../../../services/ai-action.service';
import { ClubGroup, ClubService, GroupLinkedTraining } from '../../../services/club.service';
import { ClubSessionService } from '../../../services/club-session.service';
import { ZoneService } from '../../../services/zone.service';
import { ZoneSystem } from '../../../services/zone';
import { TrainingService } from '../../../services/training.service';
import { Training, SPORT_OPTIONS, SportFilter } from '../../../models/training.model';
import { CalendarService } from '../../../services/calendar.service';
import { CoachService } from '../../../services/coach.service';
import { User } from '../../../services/auth.service';
import { AiPromptFormComponent } from './ai-prompt-form/ai-prompt-form.component';
import { TrainingSearchListComponent } from './training-search-list/training-search-list.component';
import { AthleteTagSelectorComponent } from './athlete-tag-selector/athlete-tag-selector.component';
import { TrainingActionMode } from './training-action-mode.type';
import {
  canLinkTraining as canLinkTrainingFn,
  getLoadingLabel,
  getModalTitle,
  getSubmitLabel,
  membersToAthletes,
  sessionAvailableGroups as sessionAvailableGroupsFn,
  sessionShowNoGroupOption as sessionShowNoGroupOptionFn,
  toggleTagSelection,
} from './training-action-modal.helpers';
import {
  submitAi as submitAiFlow,
  submitSelect as submitSelectFlow,
  SubmitDeps,
} from './training-action-modal.submit';
import { toDateKey } from '../../../utils/date.utils';

export type { TrainingActionMode };

/** Async data feeding the modal template, re-derived each time the modal opens. */
export interface TrainingActionVm {
  trainings: Training[];
  groups: ClubGroup[];
  athletes: User[];
  tags: string[];
  zoneSystems: ZoneSystem[];
  selectedZoneSystemId: string;
}

interface OpenContext {
  clubId?: string;
  mode: TrainingActionMode;
}

@Component({
  selector: 'app-training-action-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslateModule,
    A11yModule,
    AiPromptFormComponent,
    TrainingSearchListComponent,
    AthleteTagSelectorComponent,
  ],
  templateUrl: './training-action-modal.component.html',
  styleUrl: './training-action-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingActionModalComponent implements OnChanges {
  @Input() isOpen = false;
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
  @Output() completed = new EventEmitter<{ success: boolean; content?: string }>();

  private aiActionService = inject(AIActionService);
  private clubService = inject(ClubService);
  private clubSessionService = inject(ClubSessionService);
  private zoneService = inject(ZoneService);
  private trainingService = inject(TrainingService);
  private calendarService = inject(CalendarService);
  private coachService = inject(CoachService);
  private ngZone = inject(NgZone);
  private translate = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);

  // Tab state
  tab: 'ai' | 'select' = 'ai';

  // AI generation fields
  prompt = '';
  selectedSport: SportFilter = 'CYCLING';
  selectedGroupId = '';
  readonly sports = ['CYCLING', 'RUNNING', 'SWIMMING'];
  readonly sportOptions = SPORT_OPTIONS;

  // Select existing fields
  selectedTrainingId: string | null = null;
  searchQuery = '';

  // Schedule/assign fields
  selectedDate = '';
  notes = '';
  selectedAthleteIds: string[] = [];
  activeTags: Set<string> = new Set();

  // State
  loading = false;
  errorMessage = '';
  successMessage = '';

  /** Emits the club context each time the modal opens; null while closed. */
  private readonly openContext$ = new BehaviorSubject<OpenContext | null>(null);
  private readonly sport$ = new BehaviorSubject<SportFilter>('CYCLING');
  /** Zone system explicitly picked by the user; null falls back to the sport's default. */
  private readonly zoneOverride$ = new BehaviorSubject<string | null>(null);

  private readonly groups$: Observable<ClubGroup[]> = this.openContext$.pipe(
    switchMap((ctx) => (ctx?.clubId ? this.clubService.groups$ : of([] as ClubGroup[]))),
  );

  private readonly athletes$: Observable<User[]> = this.openContext$.pipe(
    switchMap((ctx) =>
      ctx?.clubId && ctx.mode === 'group-assign'
        ? combineLatest([this.clubService.members$, this.clubService.groups$]).pipe(
            map(([members, groups]) => membersToAthletes(members, groups)),
          )
        : of([] as User[]),
    ),
  );

  private readonly tags$: Observable<string[]> = this.openContext$.pipe(
    switchMap((ctx) =>
      ctx?.clubId && ctx.mode === 'group-assign'
        ? this.clubService.groups$.pipe(map((groups) => groups.map((g) => g.name)))
        : of([] as string[]),
    ),
  );

  private readonly zoneState$ = combineLatest([
    this.openContext$.pipe(
      switchMap((ctx) =>
        ctx
          ? this.zoneService.getMyZoneSystems().pipe(
              // HTTP errors are surfaced by the error interceptor; fall back to no zone systems.
              catchError(() => of([] as ZoneSystem[])),
              startWith([] as ZoneSystem[]),
            )
          : of([] as ZoneSystem[]),
      ),
    ),
    this.sport$,
    this.zoneOverride$,
  ]).pipe(
    map(([systems, sport, override]) => {
      const zoneSystems = systems.filter((z) => z.sportType === sport);
      const fallback = zoneSystems.find((z) => z.defaultForSport)?.id ?? '';
      return { zoneSystems, selectedZoneSystemId: override ?? fallback };
    }),
  );

  readonly vm$: Observable<TrainingActionVm> = combineLatest({
    trainings: this.trainingService.trainings$,
    groups: this.groups$,
    athletes: this.athletes$,
    tags: this.tags$,
    zone: this.zoneState$,
  }).pipe(map(({ zone, ...rest }) => ({ ...rest, ...zone })));

  get modalTitle(): string {
    return getModalTitle(this.mode, this.translate);
  }
  get submitLabel(): string {
    return getSubmitLabel(this.mode, this.tab, this.selectedAthleteIds.length, this.translate);
  }
  get loadingLabel(): string {
    return getLoadingLabel(this.mode, this.tab, this.translate);
  }

  get showSessionBanner(): boolean {
    return this.mode === 'session' && !!this.sessionInfo;
  }
  get showDatePicker(): boolean {
    return this.mode !== 'session';
  }
  get showAthleteSelect(): boolean {
    return this.mode === 'group-assign';
  }
  get showAthleteChip(): boolean {
    return this.mode === 'coach-assign' && !!this.preselectedAthletes?.length;
  }
  showTagFilter(vm: TrainingActionVm): boolean {
    return this.mode === 'group-assign' && vm.tags.length > 0;
  }
  get showNotes(): boolean {
    return this.mode !== 'session';
  }
  get showTabs(): boolean {
    return !this.preselectedTrainingId;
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
    return canLinkTrainingFn(
      this.mode,
      vm.groups,
      this.existingLinkedTrainings,
      this.sessionGroupId,
    );
  }

  canSubmit(vm: TrainingActionVm): boolean {
    if (this.loading) return false;
    if (this.mode === 'session' && !this.canLinkTraining(vm)) return false;

    if (this.tab === 'ai') {
      return !!this.prompt.trim() && !!this.selectedSport;
    }

    // Select tab
    if (!this.selectedTrainingId) return false;

    if (this.showDatePicker && !this.selectedDate) return false;

    if (
      this.mode === 'coach-assign' &&
      (!this.preselectedAthletes || this.preselectedAthletes.length === 0)
    )
      return false;
    return !(this.mode === 'group-assign' && this.selectedAthleteIds.length === 0);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && !this.isOpen) {
      this.openContext$.next(null);
      return;
    }
    if (changes['isOpen'] && this.isOpen) {
      this.resetState();
      // Most people schedule something they already built: open on "Select existing"
      // whenever the library has workouts (AI creation stays one tab away).
      this.trainingService
        .loadTrainings()
        .pipe(take(1))
        .subscribe({
          next: (list) => {
            if (list.length > 0 && this.tab === 'ai' && !this.prompt) {
              this.tab = 'select';
              this.cdr.markForCheck();
            }
          },
          error: () => undefined,
        });

      if (this.preselectedDate) {
        this.selectedDate = this.preselectedDate;
      } else if (this.mode !== 'session') {
        // Scheduling always needs a date: start from today, one chip away from tomorrow.
        this.selectedDate = toDateKey(new Date());
      }
      if (this.preselectedTrainingId) {
        this.selectedTrainingId = this.preselectedTrainingId;
        this.tab = 'select';
      }
      if (this.preselectedAthletes?.length) {
        this.selectedAthleteIds = this.preselectedAthletes.map((a) => a.id);
      }

      // Auto-select group when session belongs to a specific group
      if (this.sessionGroupId) {
        this.selectedGroupId = this.sessionGroupId;
      }

      // Load club groups (AI tag selector) and, for group-assign, members
      if (this.clubId) {
        this.clubService.loadGroups(this.clubId);
        if (this.mode === 'group-assign') {
          this.clubService.loadMembers(this.clubId);
        }
      }
      this.openContext$.next({ clubId: this.clubId, mode: this.mode });
    }
  }

  /** One-click dates for the date field: today, tomorrow, next Monday. */
  get dateShortcuts(): { key: string; date: string }[] {
    const day = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return toDateKey(d);
    };
    const dow = new Date().getDay();
    return [
      { key: 'TRAINING_ACTION.DATE_TODAY', date: day(0) },
      { key: 'TRAINING_ACTION.DATE_TOMORROW', date: day(1) },
      { key: 'TRAINING_ACTION.DATE_NEXT_MONDAY', date: day(dow === 0 ? 1 : 8 - dow) },
    ];
  }

  setTab(tab: 'ai' | 'select'): void {
    this.tab = tab;
    this.errorMessage = '';
    this.successMessage = '';
  }

  selectTraining(t: Training): void {
    this.selectedTrainingId = this.selectedTrainingId === t.id ? null : t.id;
  }

  onSportChange(sport: SportFilter): void {
    this.selectedSport = sport;
    this.zoneOverride$.next(null);
    this.sport$.next(sport);
  }

  onZoneSystemChange(id: string): void {
    this.zoneOverride$.next(id);
  }

  // --- Athlete / Tag management (group-assign) ---

  toggleAthlete(id: string): void {
    const idx = this.selectedAthleteIds.indexOf(id);
    if (idx >= 0) {
      this.selectedAthleteIds.splice(idx, 1);
    } else {
      this.selectedAthleteIds.push(id);
    }
  }

  toggleTag(tag: string, athletes: User[]): void {
    this.selectedAthleteIds = toggleTagSelection(
      tag,
      this.activeTags,
      athletes,
      this.selectedAthleteIds,
    );
  }

  // --- Submit ---

  submit(vm: TrainingActionVm): void {
    if (!this.canSubmit(vm)) return;

    if (this.tab === 'ai') {
      this.submitAi(vm.selectedZoneSystemId);
    } else {
      this.submitSelect();
    }
  }

  close(): void {
    if (this.loading) return;
    this.closed.emit();
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.isOpen && !this.loading) {
      this.close();
    }
  }

  // --- Private ---

  private get submitDeps(): SubmitDeps {
    return {
      aiActionService: this.aiActionService,
      clubSessionService: this.clubSessionService,
      calendarService: this.calendarService,
      coachService: this.coachService,
      translate: this.translate,
      ngZone: this.ngZone,
    };
  }

  private get submitCallbacks() {
    return {
      setLoading: (v: boolean) => {
        this.loading = v;
        this.cdr.markForCheck();
      },
      setError: (msg: string) => {
        this.errorMessage = msg;
        this.cdr.markForCheck();
      },
      setSuccess: (msg: string) => {
        this.successMessage = msg;
        this.cdr.markForCheck();
      },
      emitCompleted: (p: { success: boolean; content?: string }) => this.completed.emit(p),
      close: () => this.closed.emit(),
    };
  }

  private submitAi(selectedZoneSystemId: string): void {
    submitAiFlow(
      this.submitDeps,
      {
        ...this.submitCallbacks,
        onAiCreated: () => {
          this.prompt = '';
          this.trainingService.loadTrainings();
          this.tab = 'select';
          this.cdr.markForCheck();
        },
      },
      {
        prompt: this.prompt,
        mode: this.mode,
        clubId: this.clubId,
        sessionId: this.sessionId,
        groupId: this.groupId,
        selectedGroupId: this.selectedGroupId,
        selectedSport: this.selectedSport,
        selectedZoneSystemId,
      },
    );
  }

  private submitSelect(): void {
    if (!this.selectedTrainingId) return;
    submitSelectFlow(this.submitDeps, this.submitCallbacks, {
      mode: this.mode,
      clubId: this.clubId,
      groupId: this.groupId,
      sessionId: this.sessionId,
      selectedTrainingId: this.selectedTrainingId,
      selectedGroupId: this.selectedGroupId,
      selectedDate: this.selectedDate,
      notes: this.notes,
      preselectedAthleteIds: this.preselectedAthletes?.map((a) => a.id) ?? [],
      selectedAthleteIds: this.selectedAthleteIds,
    });
  }

  private resetState(): void {
    this.tab = 'ai';
    this.prompt = '';
    this.selectedSport = 'CYCLING';
    this.sport$.next('CYCLING');
    this.zoneOverride$.next(null);
    this.selectedGroupId = '';
    this.selectedTrainingId = null;
    this.searchQuery = '';
    this.selectedDate = '';
    this.notes = '';
    this.selectedAthleteIds = [];
    this.activeTags = new Set();
    this.loading = false;
    this.errorMessage = '';
    this.successMessage = '';
  }
}
