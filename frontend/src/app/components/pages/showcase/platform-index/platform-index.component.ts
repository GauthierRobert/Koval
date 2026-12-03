import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

interface PlatformModule {
  id: string;
  label: string;
  title: string;
  copy: string;
  shot: string;
  alt: string;
}

const MODULE_IDS: { id: string; key: string; shot: string }[] = [
  { id: 'calendar', key: 'CALENDAR', shot: 'calendar.png' },
  { id: 'pmc', key: 'PMC', shot: 'pmc.png' },
  { id: 'sessions', key: 'SESSIONS', shot: 'sessions.png' },
  { id: 'library', key: 'LIBRARY', shot: 'trainings.png' },
  { id: 'builder', key: 'BUILDER', shot: 'builder.png' },
  { id: 'objectives', key: 'OBJECTIVES', shot: 'objectives.png' },
  { id: 'clubs', key: 'CLUBS', shot: 'clubs.png' },
];

/** Landing-page product tour: an index of modules on the left, the selected screen on the right. */
@Component({
  selector: 'app-platform-index',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './platform-index.component.html',
  styleUrl: './platform-index.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlatformIndexComponent {
  readonly modules: PlatformModule[] = MODULE_IDS.map(({ id, key, shot }) => ({
    id,
    label: `SHOWCASE.MODULE_${key}_LABEL`,
    title: `SHOWCASE.MODULE_${key}_TITLE`,
    copy: `SHOWCASE.MODULE_${key}_COPY`,
    alt: `SHOWCASE.MODULE_${key}_ALT`,
    shot: `assets/showcase/${shot}`,
  }));

  readonly selectedIndex = signal(0);
  readonly selected = computed(() => this.modules[this.selectedIndex()]);

  select(index: number): void {
    this.selectedIndex.set(index);
  }

  /** Arrow keys move between tabs (WAI-ARIA tabs pattern). */
  onKeydown(event: KeyboardEvent, index: number): void {
    const delta = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = (index + delta + this.modules.length) % this.modules.length;
    this.select(next);
    const tabs = (event.currentTarget as HTMLElement).parentElement?.querySelectorAll('button');
    (tabs?.[next] as HTMLElement | undefined)?.focus();
  }
}
