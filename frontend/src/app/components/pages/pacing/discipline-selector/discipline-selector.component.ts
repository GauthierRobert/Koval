import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { Sport } from '../../../shared/sport-icon/sport-icon.shapes';

export const PACING_DISCIPLINES = ['TRIATHLON', 'BIKE', 'RUN', 'SWIM'] as const;
const DISCIPLINE_SPORT: Record<string, Sport> = {
  SWIM: 'SWIMMING',
  BIKE: 'CYCLING',
  RUN: 'RUNNING',
};

export const BIKE_TYPES = ['TT', 'ROAD_AERO', 'ROAD'] as const;

@Component({
  selector: 'app-discipline-selector',
  standalone: true,
  imports: [TranslatePipe, SportIconComponent],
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

  sportFor(discipline: string): Sport {
    return DISCIPLINE_SPORT[discipline] ?? 'BRICK';
  }
}
