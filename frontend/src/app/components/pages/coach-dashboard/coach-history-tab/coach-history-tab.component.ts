import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  Output,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { User } from '../../../../services/auth.service';
import { SavedSession } from '../../../../services/history.service';
import { SessionData } from '../../../../models/session-types.model';
import { effectiveAlignmentScore } from '../../../../models/alignment.model';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { SessionAnalysisComponent } from '../../session-analysis/session-analysis.component';
import { AlignmentBadgeComponent } from '../../../shared/alignment-badge/alignment-badge.component';
import { sessionDuration } from '../coach-dashboard.utils';
import { ChartPanelSkeletonComponent } from '../../../shared/skeleton/chart-panel-skeleton/chart-panel-skeleton.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { LoadPhase } from '../../../../utils/loadable.util';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { DayPipe } from '../../../shared/format/when.pipes';

@Component({
  selector: 'app-coach-history-tab',
  standalone: true,
  imports: [
    EmptyStateComponent,
    LoadErrorComponent,
    ChartPanelSkeletonComponent,
    CommonModule,
    TranslatePipe,
    SportIconComponent,
    SessionAnalysisComponent,
    AlignmentBadgeComponent,
    DayPipe,
  ],
  templateUrl: './coach-history-tab.component.html',
  styleUrl: './coach-history-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachHistoryTabComponent {
  @Input() athleteSessions$!: Observable<SessionData[]>;
  @Input() phase: LoadPhase = 'loading';
  /** A session was picked and is on its way. */
  @Input() opening = false;
  @Input() selectedAthleteSession$!: Observable<SavedSession | null>;
  @Input() selectedAthlete!: User;

  @Output() retry = new EventEmitter<void>();
  @Output() openSessionAnalysis = new EventEmitter<SessionData>();
  @Output() closeSessionAnalysis = new EventEmitter<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private opened: string | null = null;

  /** The list and the session replace each other: the focus goes to the way back, then to the row. */
  @ViewChild('back') set back(button: ElementRef<HTMLElement> | undefined) {
    if (button) button.nativeElement.focus({ preventScroll: true });
    else if (this.opened) {
      const rows = Array.from(this.host.querySelectorAll<HTMLElement>('[data-session]'));
      rows.find((row) => row.dataset['session'] === this.opened)?.focus();
      this.opened = null;
    }
  }

  readonly duration = sessionDuration;

  open(session: SessionData): void {
    this.opened = session.id;
    this.openSessionAnalysis.emit(session);
  }

  alignmentScore(s: SessionData): number | null {
    return effectiveAlignmentScore(s.alignmentScore);
  }

  trackSessionById(s: SessionData): string {
    return s.id;
  }
}
