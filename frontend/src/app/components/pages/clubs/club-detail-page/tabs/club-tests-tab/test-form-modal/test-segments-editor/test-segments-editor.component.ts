import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  SegmentResultUnit,
  SportType,
  TestSegment,
} from '../../../../../../../../services/club-test.service';
import { sportLabelKey, unitLabelKey } from '../../test-display.utils';
import { newTestItemId, segmentVariable, TestFormProblems } from '../test-form.utils';

const SPORTS: SportType[] = ['CYCLING', 'RUNNING', 'SWIMMING', 'BRICK'];
const UNITS: SegmentResultUnit[] = [
  'SECONDS',
  'WATTS',
  'PACE_S_PER_KM',
  'PACE_S_PER_100M',
  'METERS',
];

/** The efforts of a club test: one card per segment, added / removed in place. */
@Component({
  selector: 'app-test-segments-editor',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  templateUrl: './test-segments-editor.component.html',
  styleUrls: ['../test-form-shared.css', './test-segments-editor.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestSegmentsEditorComponent {
  @Input({ required: true }) segments: TestSegment[] = [];
  /** Results exist: structure is locked (no add / remove / sport, distance, unit edits). */
  @Input() locked = false;
  /** Show each segment's formula variable (when advanced settings are open). */
  @Input() showVariables = false;
  /** What a refused save found missing. */
  @Input() problems: TestFormProblems | null = null;
  @Output() segmentsChange = new EventEmitter<TestSegment[]>();

  readonly sports = SPORTS;
  readonly units = UNITS;
  readonly sportLabelKey = sportLabelKey;
  readonly unitLabelKey = unitLabelKey;
  readonly variable = segmentVariable;

  add(): void {
    if (this.locked) return;
    this.segmentsChange.emit([
      ...this.segments,
      {
        id: newTestItemId(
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
    ]);
  }

  remove(idx: number): void {
    if (this.locked) return;
    this.segmentsChange.emit(this.segments.filter((_, i) => i !== idx));
  }
}
