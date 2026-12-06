import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  OnInit,
  Output,
  ViewChild,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { ModalShellComponent } from '../../../../shared/modal-shell/modal-shell.component';
import {
  WellnessEntry,
  WellnessEntryInput,
  WellnessService,
} from '../../../../../services/wellness.service';
import { entryToInput } from '../wellness.utils';

type ScoreField = 'sleepQuality' | 'fatigue' | 'soreness' | 'stress' | 'mood';

interface ScoreRow {
  field: ScoreField;
  labelKey: string;
  /** Hint for what 1 and 5 mean on this scale. */
  hintKey: string;
}

/** Dialog to log (or edit) one day's wellness values. */
@Component({
  selector: 'app-wellness-log-modal',
  standalone: true,
  imports: [AsyncPipe, FormsModule, TranslatePipe, ModalShellComponent],
  templateUrl: './wellness-log-modal.component.html',
  styleUrl: './wellness-log-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WellnessLogModalComponent implements OnInit {
  private wellnessService = inject(WellnessService);

  /** yyyy-MM-dd of the day being logged. */
  @Input({ required: true }) date!: string;
  @Input() entry: WellnessEntry | null = null;
  @Output() closed = new EventEmitter<void>();

  @ViewChild('modal') modal?: ModalShellComponent;

  readonly scores = [1, 2, 3, 4, 5];
  readonly scoreRows: ScoreRow[] = [
    {
      field: 'sleepQuality',
      labelKey: 'WELLNESS.SLEEP_QUALITY',
      hintKey: 'WELLNESS.HINT_POOR_GREAT',
    },
    { field: 'fatigue', labelKey: 'WELLNESS.FATIGUE', hintKey: 'WELLNESS.HINT_LOW_HIGH' },
    { field: 'soreness', labelKey: 'WELLNESS.SORENESS', hintKey: 'WELLNESS.HINT_LOW_HIGH' },
    { field: 'stress', labelKey: 'WELLNESS.STRESS', hintKey: 'WELLNESS.HINT_LOW_HIGH' },
    { field: 'mood', labelKey: 'WELLNESS.MOOD', hintKey: 'WELLNESS.HINT_POOR_GREAT' },
  ];

  model: WellnessEntryInput = entryToInput(null);

  private savingSubject = new BehaviorSubject<boolean>(false);
  readonly saving$ = this.savingSubject.asObservable();
  private errorSubject = new BehaviorSubject<boolean>(false);
  readonly error$ = this.errorSubject.asObservable();

  ngOnInit(): void {
    this.model = entryToInput(this.entry);
  }

  /** Clicking the selected score again clears it. */
  setScore(field: ScoreField, value: number): void {
    this.model = { ...this.model, [field]: this.model[field] === value ? null : value };
  }

  save(): void {
    this.savingSubject.next(true);
    this.errorSubject.next(false);
    this.wellnessService.saveEntry(this.date, this.cleaned()).subscribe({
      next: () => {
        this.savingSubject.next(false);
        this.modal?.dismiss();
      },
      error: () => {
        this.savingSubject.next(false);
        this.errorSubject.next(true);
      },
    });
  }

  /** Empty number inputs come back as '' or null: send null. */
  private cleaned(): WellnessEntryInput {
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    return {
      hrvRmssd: num(this.model.hrvRmssd),
      restingHr: num(this.model.restingHr),
      sleepHours: num(this.model.sleepHours),
      sleepQuality: this.model.sleepQuality ?? null,
      fatigue: this.model.fatigue ?? null,
      soreness: this.model.soreness ?? null,
      stress: this.model.stress ?? null,
      mood: this.model.mood ?? null,
      notes: this.model.notes?.trim() || null,
    };
  }
}
