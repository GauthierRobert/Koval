import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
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
import { RouteCoordinate } from '../../../../services/pacing.service';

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
export class SessionCardDetailsComponent {
  @Input({ required: true }) session!: ClubTrainingSession;
  @Input() members: ClubMember[] = [];
  @Input() clubGroups: ClubGroup[] = [];
  @Input() currentUserId: string | null = null;
  @Input() isCoach = false;

  @Output() linkTraining = new EventEmitter<Event>();
  @Output() unlinkTraining = new EventEmitter<{ glt: GroupLinkedTraining; event: Event }>();
  @Output() navigateToTraining = new EventEmitter<{ trainingId: string; event: Event }>();
  @Output() downloadGpx = new EventEmitter<Event>();

  get cancelled(): boolean {
    return !!this.session.cancelled;
  }

  get linked(): GroupLinkedTraining[] {
    return getEffectiveLinkedTrainings(this.session);
  }

  get hasRoute(): boolean {
    return !!this.session.routeCoordinates?.length;
  }

  get hasMeetingPoint(): boolean {
    return this.session.meetingPointLat != null && this.session.meetingPointLon != null;
  }

  get meetingPointMapUrl(): string {
    return `https://www.google.com/maps?q=${this.session.meetingPointLat},${this.session.meetingPointLon}`;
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

  get routeCoordinates(): RouteCoordinate[] {
    return (this.session.routeCoordinates ?? []) as RouteCoordinate[];
  }

  get distanceKm(): string {
    const coords = this.session.routeCoordinates;
    if (!coords?.length) return '0';
    return (coords[coords.length - 1].distance / 1000).toFixed(1);
  }

  get elevationGain(): number {
    const coords = this.session.routeCoordinates;
    if (!coords || coords.length < 2) return 0;
    let gain = 0;
    for (let i = 1; i < coords.length; i++) {
      const diff = coords[i].elevation - coords[i - 1].elevation;
      if (diff > 0) gain += diff;
    }
    return Math.round(gain);
  }

  private nameOf(userId: string): string {
    return this.members.find((m) => m.userId === userId)?.displayName || userId.substring(0, 8);
  }
}
