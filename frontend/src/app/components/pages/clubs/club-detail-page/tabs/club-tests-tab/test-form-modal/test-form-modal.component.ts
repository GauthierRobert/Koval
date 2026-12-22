import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Injector,
  Input,
  OnInit,
  Output,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ClubDetail } from '../../../../../../../models/club.model';
import {
  ClubTestDetail,
  ClubTestService,
  CreateClubTestRequest,
  RankingDirection,
  RankingMetric,
  ReferenceUpdateRule,
  TestPreset,
  TestSegment,
} from '../../../../../../../services/club-test.service';
import { focusFirstInvalid } from '../../../../../../../utils/focus-invalid.util';
import { SaveErrorComponent } from '../../../../../../shared/save-error/save-error.component';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';
import { metricLabelKey, targetLabelKey } from '../test-display.utils';
import { TestSegmentsEditorComponent } from './test-segments-editor/test-segments-editor.component';
import { hasProblems, TestFormProblems, testFormProblems } from './test-form.utils';
import { TestRulesEditorComponent } from './test-rules-editor/test-rules-editor.component';

const METRICS: RankingMetric[] = ['TIME_OF_SEGMENT', 'SUM_OF_TIMES', 'COMPUTED_REFERENCE'];

@Component({
  selector: 'app-test-form-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    ModalShellComponent,
    SaveErrorComponent,
    TestSegmentsEditorComponent,
    TestRulesEditorComponent,
  ],
  templateUrl: './test-form-modal.component.html',
  styleUrls: ['./test-form-shared.css', './test-form-modal.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestFormModalComponent implements OnInit {
  @Input() club!: ClubDetail;
  /** When null, the form creates a new test; otherwise it edits the given one. */
  @Input() test: ClubTestDetail | null = null;
  @Input() saving = false;
  @Input() saveError: unknown = null;
  @Output() cancelled = new EventEmitter<void>();
  @Output() save = new EventEmitter<CreateClubTestRequest>();

  private readonly testService = inject(ClubTestService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  readonly presets$ = this.testService.presets$;
  readonly presetsPhase$ = this.testService.presetsPhase$;
  private cachedPresets: TestPreset[] = [];

  readonly metrics = METRICS;
  readonly metricLabelKey = metricLabelKey;
  readonly targetLabelKey = targetLabelKey;

  name = '';
  description = '';
  competitionMode = false;
  rankingMetric: RankingMetric | null = null;
  rankingTarget: string | null = null;
  rankingDirection: RankingDirection = 'ASC';
  segments: TestSegment[] = [];

  /** The form as it was opened, to know whether closing would lose something. */
  private initial = '';
  /** Set by the first submit: from then on every missing field is marked until it is filled in. */
  private submitted = false;

  get problems(): TestFormProblems | null {
    return this.submitted ? testFormProblems(this.toRequest()) : null;
  }

  hasChanges(): boolean {
    return JSON.stringify(this.toRequest()) !== this.initial;
  }
  rules: ReferenceUpdateRule[] = [];
  selectedPresetId = '';

  /** When true, segment/rule add+remove and sport/distance/unit edits are blocked (edit-safety). */
  hasResults = false;
  isEdit = false;
  showAdvanced = false;

  ngOnInit(): void {
    this.loadPresets();
    this.presets$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((list) => (this.cachedPresets = list));
    if (this.test) {
      this.isEdit = true;
      this.name = this.test.name;
      this.description = this.test.description ?? '';
      this.competitionMode = this.test.competitionMode;
      this.rankingMetric = this.test.rankingMetric ?? null;
      this.rankingTarget = this.test.rankingTarget ?? null;
      this.rankingDirection = this.test.rankingDirection ?? 'ASC';
      this.segments = this.test.segments.map((s) => ({ ...s }));
      this.rules = this.test.referenceUpdates.map((r) => ({ ...r }));
      this.hasResults = this.test.hasResults;
    }
    this.initial = JSON.stringify(this.toRequest());
  }

  loadPresets(): void {
    this.testService.loadPresets(this.club.id);
  }

  onPresetSelected(preset: TestPreset | null): void {
    if (!preset) return;
    this.segments = preset.segments.map((s) => ({ ...s }));
    this.rules = preset.referenceUpdates.map((r) => ({ ...r }));
    if (!this.name) this.name = this.translate.instant(preset.labelKey);
  }

  selectPresetByEvent(event: Event): void {
    const id = (event.target as HTMLSelectElement).value;
    this.selectedPresetId = id;
    if (!id) return;
    const match = this.cachedPresets.find((p) => p.id === id);
    if (match) this.onPresetSelected(match);
  }

  submit(): void {
    if (this.saving) return;
    this.submitted = true;
    const req = this.toRequest();
    const problems = testFormProblems(req);
    if (hasProblems(problems)) {
      if (problems.ruleKey.size + problems.ruleFormula.size > 0) this.showAdvanced = true;
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    this.save.emit(req);
  }

  private toRequest(): CreateClubTestRequest {
    return {
      name: this.name.trim(),
      description: this.description || null,
      competitionMode: this.competitionMode,
      rankingMetric: this.competitionMode ? this.rankingMetric : null,
      rankingTarget: this.competitionMode ? this.rankingTarget : null,
      rankingDirection: this.competitionMode ? this.rankingDirection : null,
      segments: this.segments,
      referenceUpdates: this.rules,
      presetId: null,
    };
  }
}
