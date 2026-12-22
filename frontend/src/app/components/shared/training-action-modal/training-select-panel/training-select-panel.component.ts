import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { Training } from '../../../../models/training.model';
import { AthleteTagSelectorComponent } from '../athlete-tag-selector/athlete-tag-selector.component';
import { ScheduleDateFieldComponent } from '../schedule-date-field/schedule-date-field.component';
import { TrainingActionForm, TrainingActionTarget } from '../training-action-form';
import { TrainingActionVm } from '../training-action-modal.data';
import { MissingInput, SessionLinks } from '../training-action-modal.helpers';
import { TrainingSearchListComponent } from '../training-search-list/training-search-list.component';

/** "Select existing": which workout, on which day, for whom, with what note. */
@Component({
  selector: 'app-training-select-panel',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    AthleteTagSelectorComponent,
    ScheduleDateFieldComponent,
    TrainingSearchListComponent,
  ],
  templateUrl: './training-select-panel.component.html',
  styles: `
    :host {
      display: contents;
    }
    .optional {
      font-weight: var(--weight-regular, 400);
      color: var(--text-dim);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingSelectPanelComponent {
  readonly form = input.required<TrainingActionForm>();
  readonly target = input.required<TrainingActionTarget>();
  readonly vm = input.required<TrainingActionVm>();
  readonly missing = input<MissingInput | null>(null);
  readonly loading = input(false);
  /** What the club session can still get a workout for. */
  readonly links = input.required<SessionLinks>();

  /** Double-click or Enter on a workout: pick it and confirm in one go. */
  readonly choose = output<Training>();
  readonly retryLibrary = output<void>();

  readonly planned = computed(() => this.target().mode !== 'session');
  /** Only a club gives a list to choose from; elsewhere the athletes are given. */
  readonly picksAthletes = computed(
    () => this.target().mode === 'group-assign' && !!this.target().clubId,
  );
}
