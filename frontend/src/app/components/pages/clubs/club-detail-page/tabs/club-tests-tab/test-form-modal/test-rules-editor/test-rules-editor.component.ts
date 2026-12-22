import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ReferenceTarget,
  ReferenceUpdateRule,
  TestSegment,
} from '../../../../../../../../services/club-test.service';
import { targetLabelKey } from '../../test-display.utils';
import { newTestItemId, segmentVariable, TestFormProblems } from '../test-form.utils';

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

/** Formulas that turn a test's results into profile references (FTP, threshold pace…). */
@Component({
  selector: 'app-test-rules-editor',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  templateUrl: './test-rules-editor.component.html',
  styleUrls: ['../test-form-shared.css', './test-rules-editor.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestRulesEditorComponent {
  @Input({ required: true }) rules: ReferenceUpdateRule[] = [];
  @Input() segments: TestSegment[] = [];
  /** Results exist: rules can be edited but not added or removed. */
  @Input() locked = false;
  /** What a refused save found missing. */
  @Input() problems: TestFormProblems | null = null;
  @Output() rulesChange = new EventEmitter<ReferenceUpdateRule[]>();

  readonly targets = TARGETS;
  readonly targetLabelKey = targetLabelKey;
  readonly variable = segmentVariable;

  add(): void {
    if (this.locked) return;
    this.rulesChange.emit([
      ...this.rules,
      {
        id: newTestItemId(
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
    ]);
  }

  remove(idx: number): void {
    if (this.locked) return;
    this.rulesChange.emit(this.rules.filter((_, i) => i !== idx));
  }

  insertVariable(rule: ReferenceUpdateRule, seg: TestSegment): void {
    const token = segmentVariable(seg);
    if (!token) return;
    const current = rule.formulaExpression ?? '';
    rule.formulaExpression = current.length === 0 ? token : `${current.trimEnd()} ${token}`;
  }
}
