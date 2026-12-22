import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { SavedSession } from '../../../../services/history.service';
import { formatDayHeader } from '../../../../utils/date.utils';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { PlanLinkOptionsComponent } from '../plan-link/plan-link-options.component';
import { PlanLinkStore } from '../plan-link/plan-link.store';

/** Links an activity to the planned workout it was, or records that it was not planned. */
@Component({
  selector: 'app-link-to-schedule-modal',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    EmptyStateComponent,
    LoadErrorComponent,
    ModalShellComponent,
    PlanLinkOptionsComponent,
    SaveErrorComponent,
  ],
  providers: [PlanLinkStore],
  templateUrl: './link-to-schedule-modal.component.html',
  styleUrl: './link-to-schedule-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkToScheduleModalComponent implements OnChanges {
  @Input() open = false;
  @Input() session: SavedSession | null = null;
  @Output() closed = new EventEmitter<void>();
  /** Emits the chosen scheduledWorkoutId after the link succeeds. */
  @Output() linked = new EventEmitter<string>();
  /** User confirmed this session was not part of any planned workout. */
  @Output() unplanned = new EventEmitter<void>();

  readonly store = inject(PlanLinkStore);
  readonly formatDayHeader = formatDayHeader;

  ngOnChanges(): void {
    this.store.open(this.open ? this.session : null);
  }

  confirm(): void {
    this.store.link().subscribe({
      next: (id) => this.linked.emit(id),
      error: () => undefined, // shown in the dialog (store.saveError)
    });
  }

  declareUnplanned(): void {
    this.store.markUnplanned().subscribe({
      next: () => this.unplanned.emit(),
      error: () => undefined, // shown in the dialog (store.saveError)
    });
  }
}
