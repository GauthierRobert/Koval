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
import { TranslateModule } from '@ngx-translate/core';
import { ClubDetail } from '../../../../../../../models/club.model';
import {
  ClubTestDetail,
  ClubTestService,
  CreateClubTestRequest,
  RankingDirection,
  RankingMetric,
  ReferenceTarget,
  ReferenceUpdateRule,
  SegmentResultUnit,
  SportType,
  TestPreset,
  TestSegment,
} from '../../../../../../../services/club-test.service';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';
import { metricLabelKey, sportLabelKey, targetLabelKey, unitLabelKey } from '../test-display.utils';

const SPORTS: SportType[] = ['CYCLING', 'RUNNING', 'SWIMMING', 'BRICK'];
const UNITS: SegmentResultUnit[] = [
  'SECONDS',
  'WATTS',
  'PACE_S_PER_KM',
  'PACE_S_PER_100M',
  'METERS',
];
const TARGETS: ReferenceTarget[] = [
  'FTP',
  'CRITICAL_SWIM_SPEED',
  'FUNCTIONAL_THRESHOLD_PACE',
  'PACE_5K',
  'PACE_10K',
  'PACE_HALF_MARATHON',
  'PACE_MARATHON',
  'VO2MAX_POWER',
  'VO2MAX_PACE',
  'POWER_3MIN',
  'POWER_12MIN',
  'WEIGHT_KG',
  'CUSTOM',
];
const METRICS: RankingMetric[] = ['TIME_OF_SEGMENT', 'SUM_OF_TIMES', 'COMPUTED_REFERENCE'];

@Component({
  selector: 'app-test-form-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ModalShellComponent],
  templateUrl: './test-form-modal.component.html',
  styleUrl: './test-form-modal.component.css',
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

  readonly sports = SPORTS;
  readonly units = UNITS;
  readonly targets = TARGETS;
  readonly metrics = METRICS;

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

  addSegment(): void {
    if (this.hasResults) return;
    this.segments = [
      ...this.segments,
      {
        id: TestFormModalComponent.newId(
          's',
          this.segments.map((x) => x.id),
        ),
        order: this.segments.length,
        label: '',
        sportType: 'CYCLING',
        distanceMeters: null,
        durationSeconds: null,
        resultUnit: 'SECONDS',
      },
    ];
  }

  removeSegment(idx: number): void {
    if (this.hasResults) return;
    this.segments = this.segments.filter((_, i) => i !== idx);
  }

  addRule(): void {
    if (this.hasResults) return;
    this.rules = [
      ...this.rules,
      {
        id: TestFormModalComponent.newId(
          'r',
          this.rules.map((x) => x.id),
        ),
        target: 'FTP',
        customKey: null,
        label: '',
        unit: '',
        formulaExpression: '',
        autoApply: true,
      },
    ];
  }

  /** SpEL-safe short ID — `<prefix><8 hex chars>`. Retries on the rare collision with existing IDs. */
  private static newId(prefix: 's' | 'r', existing: string[]): string {
    const taken = new Set(existing);
    for (let i = 0; i < 8; i++) {
      const candidate = prefix + Math.random().toString(16).slice(2, 10).padEnd(8, '0');
      if (!taken.has(candidate)) return candidate;
    }
    return prefix + Date.now().toString(16);
  }

  removeRule(idx: number): void {
    if (this.hasResults) return;
    this.rules = this.rules.filter((_, i) => i !== idx);
  }

  trackById(_index: number, x: { id: string }): string {
    return x.id;
  }

  sportLabelKey(s: SportType | string): string {
    return sportLabelKey(s);
  }
  unitLabelKey(u: SegmentResultUnit | string): string {
    return unitLabelKey(u);
  }
  targetLabelKey(t: ReferenceTarget | string): string {
    return targetLabelKey(t);
  }
  metricLabelKey(m: RankingMetric | string): string {
    return metricLabelKey(m);
  }

  variableHint(seg: TestSegment): string {
    if (!seg.id) return '';
    return `#seg_${seg.id}`;
  }

  insertVariable(rule: ReferenceUpdateRule, seg: TestSegment): void {
    const token = this.variableHint(seg);
    if (!token) return;
    const current = rule.formulaExpression ?? '';
    rule.formulaExpression = current.length === 0 ? token : `${current.trimEnd()} ${token}`;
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
