import { ChangeDetectionStrategy, Component, computed, effect, input, signal } from '@angular/core';
import { RaceTextPipe } from '../../../shared/format/server-text.pipes';
import { TranslatePipe } from '@ngx-translate/core';
import { BriefingGearGroup } from '../../../../services/race.service';
import { gearItemId } from '../briefing-utils';

import { IconComponent } from '../../../shared/icon/icon.component';

const STORAGE_PREFIX = 'koval.briefing.gear.';

/** Packing checklist the athlete ticks off; ticks are kept on this device, per race. */
@Component({
  selector: 'app-briefing-gear',
  standalone: true,
  imports: [IconComponent, TranslatePipe, RaceTextPipe],
  templateUrl: './briefing-gear.component.html',
  styleUrl: './briefing-gear.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BriefingGearComponent {
  readonly raceId = input.required<string>();
  readonly groups = input.required<BriefingGearGroup[]>();

  readonly checked = signal<ReadonlySet<string>>(new Set());

  readonly total = computed(() => this.groups().reduce((n, g) => n + g.items.length, 0));
  readonly done = computed(() => {
    const checked = this.checked();
    return this.groups().reduce(
      (n, g) => n + g.items.filter((i) => checked.has(gearItemId(g.name, i))).length,
      0,
    );
  });

  readonly itemId = gearItemId;

  constructor() {
    effect(() => this.checked.set(this.restore(this.raceId())));
  }

  toggle(id: string): void {
    this.checked.update((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
    this.persist();
  }

  clear(): void {
    this.checked.set(new Set());
    this.persist();
  }

  private restore(raceId: string): ReadonlySet<string> {
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + raceId);
      const ids: unknown = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : []);
    } catch {
      return new Set();
    }
  }

  private persist(): void {
    try {
      const key = STORAGE_PREFIX + this.raceId();
      const ids = [...this.checked()];
      if (ids.length) localStorage.setItem(key, JSON.stringify(ids));
      else localStorage.removeItem(key);
    } catch {
      // Storage full or disabled: the ticks just won't survive a reload.
    }
  }
}
