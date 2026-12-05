import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnInit,
  Output,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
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
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';
import { metricLabelKey, targetLabelKey } from '../test-display.utils';
import { TestSegmentsEditorComponent } from './test-segments-editor/test-segments-editor.component';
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
  @Output() cancelled = new EventEmitter<void>();
  @Output() save = new EventEmitter<CreateClubTestRequest>();

  private readonly testService = inject(ClubTestService);
  private readonly destroyRef = inject(DestroyRef);
  readonly presets$ = this.testService.presets$;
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

  /** Why the test can't be saved yet (the backend needs a name and at least one effort). */
  get saveHintKey(): string | null {
    if (!this.name.trim()) return 'CLUB_TESTS.HINT_NAME_REQUIRED';
    if (this.segments.length === 0) return 'CLUB_TESTS.HINT_SEGMENT_REQUIRED';
    return null;
  }
  rules: ReferenceUpdateRule[] = [];
  selectedPresetId = '';

  /** When true, segment/rule add+remove and sport/distance/unit edits are blocked (edit-safety). */
  hasResults = false;
  isEdit = false;
  showAdvanced = false;

  ngOnInit(): void {
    this.testService.loadPresets(this.club.id);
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
  }

  onPresetSelected(preset: TestPreset | null): void {
    if (!preset) return;
    this.segments = preset.segments.map((s) => ({ ...s }));
    this.rules = preset.referenceUpdates.map((r) => ({ ...r }));
    if (!this.name) this.name = preset.id.replace(/-/g, ' ');
  }

  selectPresetByEvent(event: Event): void {
    const id = (event.target as HTMLSelectElement).value;
    this.selectedPresetId = id;
    if (!id) return;
    const match = this.cachedPresets.find((p) => p.id === id);
    if (match) this.onPresetSelected(match);
  }

  submit(): void {
    if (!this.name.trim()) return;
    const req: CreateClubTestRequest = {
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
    this.save.emit(req);
  }
}
