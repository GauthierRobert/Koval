import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * Right-hand placeholder when no athlete is open and the roster is empty:
 * an invite call to action once loading is done, a "select an athlete" hint before.
 */
@Component({
  selector: 'app-coach-empty-roster',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './coach-empty-roster.component.html',
  styleUrl: './coach-empty-roster.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachEmptyRosterComponent {
  /** True once the athlete list has finished loading (and is empty). */
  @Input() loaded = false;

  @Output() invite = new EventEmitter<void>();
}
