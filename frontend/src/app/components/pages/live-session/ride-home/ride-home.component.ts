import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';

/** The ride page before anything is picked: a picture of grandma's world and two ways into it. */
@Component({
  selector: 'app-ride-home',
  standalone: true,
  imports: [RouterLink, TranslatePipe, IconComponent],
  templateUrl: './ride-home.component.html',
  styleUrl: './ride-home.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideHomeComponent {
  readonly freeRide = output<void>();
}
