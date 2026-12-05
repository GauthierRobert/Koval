import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

export const PACING_DISCIPLINES = ['TRIATHLON', 'BIKE', 'RUN', 'SWIM'] as const;
export const BIKE_TYPES = ['TT', 'ROAD_AERO', 'ROAD'] as const;

@Component({
  selector: 'app-discipline-selector',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './discipline-selector.component.html',
  styleUrl: './discipline-selector.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DisciplineSelectorComponent {
  @Input() discipline = 'TRIATHLON';
  @Input() bikeType = 'ROAD_AERO';
  @Input() showBikeType = false;

  @Output() disciplineChange = new EventEmitter<string>();
  @Output() bikeTypeChange = new EventEmitter<string>();

  readonly disciplines = PACING_DISCIPLINES;
  readonly bikeTypes = BIKE_TYPES;
}
