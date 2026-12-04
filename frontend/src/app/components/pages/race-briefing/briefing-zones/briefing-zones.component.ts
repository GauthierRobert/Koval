import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { BriefingZoneTarget } from '../../../../services/race.service';
import { zoneBar } from '../briefing-utils';

/** The athlete's zones for each sport of the race, drawn on a shared 0–200% scale. */
@Component({
  selector: 'app-briefing-zones',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './briefing-zones.component.html',
  styleUrl: './briefing-zones.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BriefingZonesComponent {
  readonly targets = input.required<BriefingZoneTarget[]>();

  readonly views = computed(() =>
    this.targets().map((target) => ({
      target,
      zones: target.zones.map((zone) => ({ zone, bar: zoneBar(zone) })),
    })),
  );
}
