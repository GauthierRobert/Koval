import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AthleteProfile, PacingContext } from '../../../../services/pacing.service';
import { Race } from '../../../../services/race.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { GpxUploadZoneComponent } from '../gpx-upload-zone/gpx-upload-zone.component';
import { DisciplineSelectorComponent } from '../discipline-selector/discipline-selector.component';
import { PacingAthleteFieldsComponent } from '../pacing-athlete-fields/pacing-athlete-fields.component';
import { PacingStrategyFieldsComponent } from '../pacing-strategy-fields/pacing-strategy-fields.component';
import { GpxCourse } from '../gpx-course.util';
import { needsBike, needsRun } from '../pacing-page.helpers';

/** Edit the inputs of a generated plan and regenerate it, without leaving the results. */
@Component({
  selector: 'app-pacing-settings-modal',
  standalone: true,
  imports: [
    TranslatePipe,
    ModalShellComponent,
    GpxUploadZoneComponent,
    DisciplineSelectorComponent,
    PacingAthleteFieldsComponent,
    PacingStrategyFieldsComponent,
  ],
  templateUrl: './pacing-settings-modal.component.html',
  styleUrl: './pacing-settings-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingSettingsModalComponent {
  @Input({ required: true }) profile!: AthleteProfile;
  @Input() discipline = 'TRIATHLON';
  @Input() linkedRace: Race | null = null;
  @Input() bikeCourse: GpxCourse | null = null;
  @Input() runCourse: GpxCourse | null = null;
  @Input() bikeLoops = 1;
  @Input() runLoops = 1;
  @Input() targetPowerPct: number | null = null;
  @Input() targetPacePct: number | null = null;
  @Input() loading = false;
  /** Something was changed: closing asks first. */
  @Input() unsaved = false;
  @Input() blockedReason: string | null = null;
  @Input() error: string | null = null;
  @Input() context: PacingContext | null = null;

  @Output() closed = new EventEmitter<void>();
  @Output() regenerate = new EventEmitter<void>();
  @Output() disciplineChange = new EventEmitter<string>();
  @Output() bikeTypeChange = new EventEmitter<string>();
  @Output() profileChange = new EventEmitter<AthleteProfile>();
  @Output() targetPowerPctChange = new EventEmitter<number | null>();
  @Output() targetPacePctChange = new EventEmitter<number | null>();
  @Output() courseSelected = new EventEmitter<{ leg: 'bike' | 'run'; course: GpxCourse }>();
  @Output() bikeLoopsChange = new EventEmitter<number>();
  @Output() runLoopsChange = new EventEmitter<number>();

  readonly needsBike = needsBike;
  readonly needsRun = needsRun;
}
