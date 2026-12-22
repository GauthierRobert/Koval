import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { SPORT_OPTIONS } from '../../../../models/training.model';
import { TrainingActionForm, TrainingActionTarget } from '../training-action-form';
import { TrainingActionVm } from '../training-action-modal.data';
import { SessionLinks } from '../training-action-modal.helpers';

/** "Create with AI": the sport, the zones and the workout in the athlete's words. */
@Component({
  selector: 'app-ai-prompt-form',
  standalone: true,
  imports: [AsyncPipe, FormsModule, TranslatePipe],
  templateUrl: './ai-prompt-form.component.html',
  styleUrl: './ai-prompt-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiPromptFormComponent {
  readonly form = input.required<TrainingActionForm>();
  readonly target = input.required<TrainingActionTarget>();
  readonly vm = input.required<TrainingActionVm>();
  readonly links = input.required<SessionLinks>();
  readonly loading = input(false);
  /** Generating was tried without a description. */
  readonly missing = input(false);

  readonly sportOptions = SPORT_OPTIONS;
}
