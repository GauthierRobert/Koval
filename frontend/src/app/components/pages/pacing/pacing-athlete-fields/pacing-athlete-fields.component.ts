import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { AthleteProfile } from '../../../../services/pacing.service';
import { ThresholdFieldComponent } from '../../thresholds-page/threshold-field/threshold-field.component';
import { needsBike, needsRun, needsSwim } from '../pacing-page.helpers';

/** The athlete's reference numbers the plan is built from (FTP, weight, thresholds). */
@Component({
  selector: 'app-pacing-athlete-fields',
  standalone: true,
  imports: [ThresholdFieldComponent],
  templateUrl: './pacing-athlete-fields.component.html',
  styleUrl: '../pacing-fields.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingAthleteFieldsComponent {
  @Input({ required: true }) profile!: AthleteProfile;
  @Input() discipline = 'TRIATHLON';
  /** Prefix for input ids, so the page and the modal can both be in the DOM. */
  @Input() idPrefix = 'pacing';

  @Output() profileChange = new EventEmitter<AthleteProfile>();

  readonly needsBike = needsBike;
  readonly needsRun = needsRun;
  readonly needsSwim = needsSwim;

  patch(change: Partial<AthleteProfile>): void {
    this.profileChange.emit({ ...this.profile, ...change });
  }
}
