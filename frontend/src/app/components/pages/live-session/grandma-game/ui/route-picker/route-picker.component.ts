import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { MapId } from '../../maps/map-types';
import { RouteSummary } from '../map-geometry';

/** Choose one of the hardcoded routes before riding. */
@Component({
  selector: 'app-route-picker',
  standalone: true,
  imports: [DecimalPipe, TranslateModule],
  templateUrl: './route-picker.component.html',
  styleUrl: './route-picker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoutePickerComponent {
  @Input({ required: true }) routes: RouteSummary[] = [];
  @Input() selectedId: MapId = 'polder';
  @Input() canCancel = false;
  @Output() selectedIdChange = new EventEmitter<MapId>();
  @Output() ride = new EventEmitter<MapId>();
  @Output() back = new EventEmitter<void>();

  readonly difficultyDots = [1, 2, 3];

  select(id: MapId): void {
    this.selectedId = id;
    this.selectedIdChange.emit(id);
  }
}
