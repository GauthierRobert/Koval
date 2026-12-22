import {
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
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ClubTestIteration,
  ClubTestResult,
  RecordResultRequest,
} from '../../../../../../../services/club-test.service';
import { focusFirstInvalid } from '../../../../../../../utils/focus-invalid.util';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../../../../shared/save-error/save-error.component';
import { unitLabelKey } from '../test-display.utils';
import {
  entryProblem,
  isTimeUnit,
  ResultEntry,
  toEntry,
  toSegmentResults,
} from './result-entry.util';
import { DurationPipe } from '../../../../../../shared/format/duration.pipe';

/** `athleteId` of the person using the app (the backend takes none for them). */
const MYSELF = '';

/** Enters or corrects the result of one athlete for a test period. One result per athlete. */
@Component({
  selector: 'app-result-entry-modal',
  standalone: true,
  imports: [FormsModule, TranslatePipe, ModalShellComponent, SaveErrorComponent, DurationPipe],
  templateUrl: './result-entry-modal.component.html',
  styleUrl: './result-entry-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResultEntryModalComponent implements OnInit {
  readonly iteration = input.required<ClubTestIteration>();
  /** The result being corrected; null to enter a new one. */
  readonly existing = input<ClubTestResult | null>(null);
  /** Every result of the period, to say when saving would replace one. */
  readonly recorded = input<ClubTestResult[]>([]);
  readonly coachMode = input(false);
  /** Club members a coach can record a result for. */
  readonly members = input<Array<{ userId: string; displayName: string }>>([]);
  readonly currentUserId = input<string | null>(null);
  readonly saving = input(false);
  readonly saveError = input<unknown>(null);
  readonly cancelled = output<void>();
  readonly save = output<RecordResultRequest>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  entries: ResultEntry[] = [];
  notes = '';
  /** Null until a coach has said who the result is for. */
  readonly athleteId = signal<string | null>(MYSELF);
  readonly otherMembers = computed(() =>
    this.members().filter((m) => m.userId !== this.currentUserId()),
  );
  /** The result already recorded for the picked athlete, which this one replaces. */
  readonly replaced = computed(() => {
    const id = this.athleteId();
    if (this.existing() || id === null) return null;
    const athleteId = id === MYSELF ? this.currentUserId() : id;
    return this.recorded().find((r) => r.athleteId === athleteId) ?? null;
  });

  readonly submitted = signal(false);
  readonly isTimeUnit = isTimeUnit;
  readonly unitLabelKey = unitLabelKey;
  readonly problem = entryProblem;

  ngOnInit(): void {
    const existing = this.existing();
    this.athleteId.set(existing ? existing.athleteId : this.coachMode() ? null : MYSELF);
    this.fill(existing);
  }

  pickAthlete(id: string | null): void {
    this.athleteId.set(id);
    const replaced = this.replaced();
    if (replaced && this.isEmpty()) this.fill(replaced);
  }

  isEmpty(): boolean {
    return Object.keys(toSegmentResults(this.entries)).length === 0;
  }

  submit(): void {
    if (this.saving()) return;
    this.submitted.set(true);
    const athleteId = this.athleteId();
    if (athleteId === null || this.isEmpty() || this.entries.some((e) => entryProblem(e))) {
      focusFirstInvalid(this.host, this.injector);
      return;
    }
    this.save.emit({
      athleteId: athleteId || null,
      segmentResults: toSegmentResults(this.entries),
      notes: this.notes.trim() || null,
    });
  }

  private fill(result: ClubTestResult | null): void {
    this.entries = this.iteration().segments.map((segment) => toEntry(segment, result));
    this.notes = result?.notes ?? '';
  }
}
