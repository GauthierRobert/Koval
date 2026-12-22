import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay } from 'rxjs/operators';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ClubGroup,
  ClubMember,
  ClubTrainingSession,
  GroupLinkedTraining,
  getEffectiveLinkedTrainings,
} from '../../../../services/club.service';
import { RouteMapComponent } from '../../../pages/pacing/route-map/route-map.component';
import { ClubSessionService } from '../../../../services/club-session.service';
import { SessionRouteView, sessionRouteView } from './session-route.util';

import { IconComponent } from '../../icon/icon.component';

/** Expanded body of a session card: description, workout, route and attendee list. */
@Component({
  selector: 'app-session-card-details',
  standalone: true,
  imports: [IconComponent, CommonModule, TranslatePipe, RouteMapComponent],
  templateUrl: './session-card-details.component.html',
  styleUrl: './session-card-details.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionCardDetailsComponent implements OnChanges {
  private readonly sessionService = inject(ClubSessionService);

  @Input({ required: true }) session!: ClubTrainingSession;
  @Input() members: ClubMember[] = [];
  @Input() clubGroups: ClubGroup[] = [];
  @Input() currentUserId: string | null = null;
  @Input() isCoach = false;

  @Output() linkTraining = new EventEmitter<void>();
  @Output() unlinkTraining = new EventEmitter<GroupLinkedTraining>();
  @Output() navigateToTraining = new EventEmitter<string>();
  @Output() downloadGpx = new EventEmitter<void>();

  get cancelled(): boolean {
    return !!this.session.cancelled;
  }

  get linked(): GroupLinkedTraining[] {
    return getEffectiveLinkedTrainings(this.session);
  }

  /** Session lists leave route points out: they are fetched when the card opens. */
  route$: Observable<SessionRouteView | null> = of(null);

  get hasRoute(): boolean {
    return !!this.session.gpxFileName || !!this.session.routeCoordinates?.length;
  }

  ngOnChanges(changes: SimpleChanges): void {
    const previous = changes['session']?.previousValue as ClubTrainingSession | undefined;
    if (!changes['session'] || this.sameRoute(previous)) return;
    const inline = this.session.routeCoordinates;
    this.route$ = inline?.length
      ? of(sessionRouteView(inline))
      : this.session.gpxFileName
        ? this.sessionService.getSessionRoute(this.session.clubId, this.session.id).pipe(
            map(sessionRouteView),
            // The error interceptor already reports the failure; the card just shows no map.
            catchError(() => of(null)),
            shareReplay({ bufferSize: 1, refCount: true }),
          )
        : of(null);
  }

  /** A refreshed session object for the same route keeps the route already loaded. */
  private sameRoute(previous: ClubTrainingSession | undefined): boolean {
    return (
      !!previous &&
      previous.id === this.session.id &&
      previous.gpxFileName === this.session.gpxFileName &&
      previous.routeCoordinates === this.session.routeCoordinates
    );
  }

  get hasMeetingPoint(): boolean {
    return this.session.meetingPointLat != null && this.session.meetingPointLon != null;
  }

  /** The exact point when the organiser picked one, else a search for the place's name. */
  get mapUrl(): string {
    const { meetingPointLat, meetingPointLon, location } = this.session;
    const query = this.hasMeetingPoint ? `${meetingPointLat},${meetingPointLon}` : (location ?? '');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }

  /** Coaches can attach one workout per group (or one for everybody). */
  get canLinkMore(): boolean {
    const effective = this.linked;
    if (effective.some((glt) => !glt.clubGroupId)) return false;
    if (this.clubGroups.length === 0) return effective.length === 0;
    const linkedGroupIds = new Set(
      effective.filter((g) => g.clubGroupId).map((g) => g.clubGroupId),
    );
    return this.clubGroups.some((g) => !linkedGroupIds.has(g.id));
  }

  isInUserGroup(glt: GroupLinkedTraining): boolean {
    if (!glt.clubGroupId || !this.currentUserId) return true;
    return this.clubGroups.some(
      (g) => g.id === glt.clubGroupId && g.memberIds.includes(this.currentUserId!),
    );
  }

  get participants(): string[] {
    return this.session.participantIds.map((id) => this.nameOf(id));
  }

  get waiting(): string[] {
    return (this.session.waitingList ?? []).map((e) => this.nameOf(e.userId));
  }

  private nameOf(userId: string): string {
    return this.members.find((m) => m.userId === userId)?.displayName || userId.substring(0, 8);
  }
}
