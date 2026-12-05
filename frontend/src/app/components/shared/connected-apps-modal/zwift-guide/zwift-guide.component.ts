import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../icon/icon.component';

/**
 * How to ride a Koval workout in Zwift. Zwift has no public API (third-party apps need its
 * written authorization), so workouts travel as .zwo files dropped in Zwift's workouts folder.
 */
@Component({
  selector: 'app-zwift-guide',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  templateUrl: './zwift-guide.component.html',
  styleUrl: './zwift-guide.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZwiftGuideComponent {
  readonly expanded = signal(false);

  readonly folders = [
    { os: 'Windows', path: 'Documents\\Zwift\\Workouts\\<ID>' },
    { os: 'macOS', path: 'Documents/Zwift/Workouts/<ID>' },
  ];
}
