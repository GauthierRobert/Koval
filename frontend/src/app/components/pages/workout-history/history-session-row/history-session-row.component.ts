import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { TranslatePipe } from '@ngx-translate/core';
import { SavedSession } from '../../../../services/history.service';
import { alignmentZone, effectiveAlignmentScore } from '../../../../models/alignment.model';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { SessionActionKind } from '../../session-analysis/session-action-panel/session-action-panel.component';
import {
  formatDistanceKm,
  formatShortDate,
  formatShortDuration,
  sessionTss,
  sportColor,
} from '../history-list.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

export type SessionRowAction = 'compare' | 'linkPlan' | 'linkSessions' | 'download' | 'delete';

const MENU_POSITIONS: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
  { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
];

/**
 * One activity in the history list: sport, title, date / duration / distance and load.
 * Secondary actions (compare, link, download) sit behind a single "more" menu so they never
 * cover the row. `compact` renders only the sport tile for the collapsed icon rail.
 */
@Component({
  selector: 'app-history-session-row',
  standalone: true,
  imports: [
    IconComponent,
    TranslatePipe,
    SportIconComponent,
    CdkConnectedOverlay,
    CdkOverlayOrigin,
  ],
  templateUrl: './history-session-row.component.html',
  styleUrl: './history-session-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistorySessionRowComponent {
  readonly session = input.required<SavedSession>();
  readonly selected = input(false);
  readonly compact = input(false);
  readonly ftp = input<number | null>(null);
  readonly pendingAction = input<SessionActionKind | null>(null);

  readonly open = output<SavedSession>();
  readonly action = output<{ kind: SessionRowAction; session: SavedSession }>();

  readonly positions = MENU_POSITIONS;
  menuOpen = false;

  readonly date = computed(() => formatShortDate(this.session().date));
  readonly duration = computed(() => formatShortDuration(this.session().totalDuration));
  readonly distance = computed(() => formatDistanceKm(this.session().totalDistance));
  readonly tss = computed(() => sessionTss(this.session(), this.ftp()));
  readonly alignment = computed(() => {
    const score = effectiveAlignmentScore(this.session().alignmentScore);
    return score == null ? null : { score, zone: alignmentZone(score) };
  });
  readonly color = computed(() => sportColor(this.session().sportType));
  readonly railTitle = computed(() => `${this.session().title} · ${this.date()}`);

  toggleMenu(event: Event): void {
    event.stopPropagation();
    this.menuOpen = !this.menuOpen;
  }

  run(kind: SessionRowAction): void {
    this.menuOpen = false;
    this.action.emit({ kind, session: this.session() });
  }
}
