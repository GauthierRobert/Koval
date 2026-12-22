import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubTestIteration } from '../../../../../../../services/club-test.service';
import { sportLabelKey, targetLabelKey, unitLabelKey } from '../test-display.utils';
import { readableFormula } from '../test-form-modal/test-form.utils';
import { DurationPipe } from '../../../../../../shared/format/duration.pipe';

/** What athletes do in the test, step by step, and which references it updates. */
@Component({
  selector: 'app-test-protocol',
  standalone: true,
  imports: [TranslatePipe, DurationPipe],
  templateUrl: './test-protocol.component.html',
  styleUrl: './test-protocol.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestProtocolComponent {
  readonly iteration = input.required<ClubTestIteration>();

  readonly sportLabelKey = sportLabelKey;
  readonly unitLabelKey = unitLabelKey;
  readonly targetLabelKey = targetLabelKey;
  readonly readableFormula = readableFormula;
}
