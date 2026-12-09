import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { TRAINING_TYPE_COLORS, TrainingType } from '../../../../models/training.model';
import { CalendarAction, CalendarDragState } from '../calendar-actions';
import { CalendarEntry, formatDurationShort, toDateKey } from '../calendar.utils';
import { buildCardView, CardMenuItem } from './calendar-entry-card.view';

import { IconComponent } from '../../../shared/icon/icon.component';
import { AuthService } from '../../../../services/auth.service';
import { connectedSyncProviders } from '../../../../services/workout-sync.service';

const SPORT_VARS: Record<string, string> = {
  CYCLING: 'var(--sport-cycling)',
  RUNNING: 'var(--sport-running)',
  SWIMMING: 'var(--sport-swimming)',
  BRICK: 'var(--sport-triathlon)',
};

/**
 * One calendar entry (planned workout, completed workout, recorded activity or club session).
 * `full` is the week/agenda card with its actions; `compact` is the one-line month chip.
 */
@Component({
  selector: 'app-calendar-entry-card',
  standalone: true,
  imports: [IconComponent, SportIconComponent, TranslatePipe],
  templateUrl: './calendar-entry-card.component.html',
  styleUrl: './calendar-entry-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarEntryCardComponent {
  readonly entry = input.required<CalendarEntry>();
  readonly density = input<'full' | 'compact'>('full');
  /** The day this card sits on is before today: a still-pending workout was missed. */
  readonly past = input(false);
  readonly action = output<CalendarAction>();

  private readonly drag = inject(CalendarDragState, { optional: true });
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly user = toSignal(inject(AuthService).user$, { initialValue: null });

  readonly menuOpen = signal(false);
  /** Apps the athlete can send their own planned workout to from the menu. */
  private readonly sendTo = computed(() => {
    const entry = this.entry();
    const user = this.user();
    if (entry.kind !== 'scheduled' || !user || entry.scheduled.athleteId !== user.id) return [];
    return connectedSyncProviders(user, entry.scheduled.sportType);
  });
  readonly view = computed(() => buildCardView(this.entry(), this.past(), this.sendTo()));
  readonly sportColor = computed(() => SPORT_VARS[this.view().sport] ?? 'var(--text-muted)');
  readonly typeColor = computed(() => {
    const type = this.view().trainingType;
    return type ? (TRAINING_TYPE_COLORS[type as TrainingType] ?? null) : null;
  });
  readonly isDragging = computed(() => {
    const dragged = this.drag?.dragged();
    return !!dragged && dragged.id === this.view().workout?.id;
  });
  /** Completing a workout planned for a later day makes no sense yet. */
  readonly completeDisabled = computed(() => {
    const workout = this.view().workout;
    return !!workout && workout.scheduledDate > toDateKey(new Date());
  });

  readonly formatDuration = formatDurationShort;

  open(): void {
    this.action.emit({ type: 'open', entry: this.entry() });
  }

  complete(event: Event): void {
    event.stopPropagation();
    const workout = this.view().workout;
    if (workout) this.action.emit({ type: 'complete', workout });
  }

  toggleMenu(event: Event): void {
    event.stopPropagation();
    this.menuOpen.update((open) => !open);
  }

  runMenuItem(item: CardMenuItem, event: Event): void {
    event.stopPropagation();
    this.menuOpen.set(false);
    const { workout, removable, session } = this.view();
    switch (item.id) {
      case 'skip':
      case 'reschedule':
        if (workout) this.action.emit({ type: item.id, workout });
        break;
      case 'send':
        if (workout && item.providerId) {
          this.action.emit({ type: 'send', workout, providerId: item.providerId });
        }
        break;
      case 'delete':
      case 'copy':
        if (removable) this.action.emit({ type: item.id, workout: removable });
        break;
      case 'link-plan':
      case 'link-club':
        if (session) this.action.emit({ type: item.id, session });
        break;
    }
  }

  joinOrLeave(event: Event): void {
    event.stopPropagation();
    const clubSession = this.view().clubSession;
    if (!clubSession) return;
    const leaving = clubSession.joined || clubSession.onWaitingList;
    this.action.emit({ type: leaving ? 'leave' : 'join', clubSession });
  }

  onDragStart(event: DragEvent): void {
    const workout = this.view().workout;
    if (!workout || !this.drag) return;
    this.menuOpen.set(false);
    event.dataTransfer?.setData('text/plain', workout.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copyMove';
    this.drag.start(workout);
  }

  onDragEnd(): void {
    this.drag?.end();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (this.menuOpen() && !this.host.nativeElement.contains(event.target as Node)) {
      this.menuOpen.set(false);
    }
  }

  @HostListener('keydown.escape')
  onEscape(): void {
    this.menuOpen.set(false);
  }
}
