import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { User } from '../../../../models/user.model';
import { ZoneSystem } from '../../../../services/zone';
import { ZoneService } from '../../../../services/zone.service';
import { ZonesPanelComponent } from '../../../shared/zones-panel/zones-panel.component';

/** Read-only zones of the athlete a coach is viewing, computed from the athlete's values. */
@Component({
  selector: 'app-athlete-zones',
  standalone: true,
  imports: [ZonesPanelComponent],
  template: `<app-zones-panel
    [values]="athlete()"
    [systems]="systems()"
    [sportSelectable]="true"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AthleteZonesComponent {
  readonly athlete = input.required<User>();

  /** The coach's own zone systems, which they apply to their athletes. */
  readonly systems = toSignal(
    inject(ZoneService)
      .getMyZoneSystems()
      .pipe(catchError(() => of([] as ZoneSystem[]))),
    { initialValue: [] as ZoneSystem[] },
  );
}
