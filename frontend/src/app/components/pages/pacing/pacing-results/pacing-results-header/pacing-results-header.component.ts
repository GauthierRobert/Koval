import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { MENU_BELOW_END } from '../../../../../utils/menu-positions.util';
import { IconComponent } from '../../../../shared/icon/icon.component';
import { RovingRadiosDirective } from '../../../../shared/roving-radios/roving-radios.directive';
import { KeepFocusDirective } from '../../../../shared/keep-focus/keep-focus.directive';

export interface InputFact {
  key: string;
  params?: Record<string, string | number>;
}

/** Plan identity (course, distance, climbing), discipline tabs, the inputs in words, and the page actions. */
@Component({
  selector: 'app-pacing-results-header',
  standalone: true,
  imports: [
    KeepFocusDirective,
    RovingRadiosDirective,
    TranslatePipe,
    IconComponent,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
  ],
  templateUrl: './pacing-results-header.component.html',
  styleUrl: './pacing-results-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacingResultsHeaderComponent {
  readonly menuPositions = MENU_BELOW_END;

  readonly title = input.required<string>();
  readonly eyebrowKey = input.required<string>();
  readonly meta = input<InputFact[]>([]);
  readonly facts = input<InputFact[]>([]);
  readonly tabs = input<string[]>([]);
  readonly activeTab = input<string>('BIKE');

  /** True once this plan is stored in the athlete's saved plans. */
  readonly saved = input(false);
  /** True while a save or export request is running. */
  readonly busy = input(false);

  readonly savePlan = output<void>();
  readonly exportCsv = output<void>();
  readonly print = output<void>();
  readonly tabChange = output<string>();
  readonly editInputs = output<void>();
  readonly newPlan = output<void>();
}
