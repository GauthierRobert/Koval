import { readableTextOn } from '../../../utils/readable-text.util';
import { RouterLink } from '@angular/router';
import { ChangeDetectionStrategy, Component, inject, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, map, Observable, of, switchMap } from 'rxjs';
import { AuthService, User } from '../../../services/auth.service';
import { Zone, ZoneSystem } from '../../../services/zone';
import { ZoneService } from '../../../services/zone.service';
import { ZoneClassificationService } from '../../../services/zone-classification.service';
import {
  formatPace as sharedFormatPace,
  formatPaceCompact,
} from '../../shared/format/format.utils';

type Sport = 'CYCLING' | 'RUNNING' | 'SWIMMING';

@Component({
  selector: 'app-physiology-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslateModule],
  templateUrl: './physiology-page.component.html',
  styleUrl: './physiology-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhysiologyPageComponent implements OnInit {
  /** When set, use this user instead of the authenticated user */
  private overrideUser$ = new BehaviorSubject<User | null>(null);

  @Input() set overrideUser(u: User | null) {
    this.overrideUser$.next(u);
  }

  /** When true, hides the page header (title + subtitle) */
  @Input() embedded = false;

  user$: Observable<User | null>;

  private activeSport$ = new BehaviorSubject<Sport>('CYCLING');
  private zoneSystems$ = new BehaviorSubject<ZoneSystem[]>([]);

  coachZonesForSport$: Observable<ZoneSystem[]> = combineLatest([
    this.zoneSystems$,
    this.activeSport$,
  ]).pipe(map(([systems, sport]) => systems.filter((s) => s.sportType === sport)));

  get activeSport(): Sport {
    return this.activeSport$.value;
  }
  set activeSport(value: Sport) {
    this.activeSport$.next(value);
  }

  readonly zones: Record<Sport, Zone[]> = {
    CYCLING: [
      { label: 'Z1', low: 0, high: 55, description: 'PHYSIOLOGY.ZONE_ACTIVE_RECOVERY' },
      { label: 'Z2', low: 56, high: 75, description: 'PHYSIOLOGY.ZONE_ENDURANCE' },
      { label: 'Z3', low: 76, high: 90, description: 'PHYSIOLOGY.ZONE_TEMPO' },
      { label: 'Z4', low: 91, high: 105, description: 'PHYSIOLOGY.ZONE_THRESHOLD' },
      { label: 'Z5', low: 106, high: 120, description: 'PHYSIOLOGY.ZONE_VO2MAX' },
      { label: 'Z6', low: 121, high: 150, description: 'PHYSIOLOGY.ZONE_ANAEROBIC' },
      { label: 'Z7', low: 151, high: 300, description: 'PHYSIOLOGY.ZONE_NEUROMUSCULAR' },
    ],
    RUNNING: [
      { label: 'Z1', low: 0, high: 75, description: 'PHYSIOLOGY.ZONE_EASY' },
      { label: 'Z2', low: 76, high: 85, description: 'PHYSIOLOGY.ZONE_AEROBIC' },
      { label: 'Z3', low: 86, high: 95, description: 'PHYSIOLOGY.ZONE_TEMPO' },
      { label: 'Z4', low: 96, high: 105, description: 'PHYSIOLOGY.ZONE_THRESHOLD' },
      { label: 'Z5', low: 106, high: 120, description: 'PHYSIOLOGY.ZONE_VO2MAX' },
    ],
    SWIMMING: [
      { label: 'Z1', low: 80, high: 87, description: 'PHYSIOLOGY.ZONE_RECOVERY' },
      { label: 'Z2', low: 88, high: 93, description: 'PHYSIOLOGY.ZONE_ENDURANCE' },
      { label: 'Z3', low: 94, high: 100, description: 'PHYSIOLOGY.ZONE_TEMPO' },
      { label: 'Z4', low: 101, high: 105, description: 'PHYSIOLOGY.ZONE_THRESHOLD' },
      { label: 'Z5', low: 106, high: 145, description: 'PHYSIOLOGY.ZONE_VO2MAX_SPRINT' },
    ],
  };

  private translate = inject(TranslateService);
  private zoneCls = inject(ZoneClassificationService);

  constructor(
    private authService: AuthService,
    private zoneService: ZoneService,
  ) {
    this.user$ = this.overrideUser$.pipe(
      switchMap((override) => (override ? of(override) : this.authService.user$)),
    );
  }

  ngOnInit(): void {
    this.zoneService.getMyZoneSystems().subscribe({
      next: (systems) => this.zoneSystems$.next(systems),
      error: () => this.zoneSystems$.next([]),
    });
  }

  /** Zone-bar label colour that stays readable on the segment's fill. */
  labelColorOn(fill: string): string {
    return readableTextOn(fill);
  }

  getZoneColor(i: number): string {
    return this.zoneCls.getZoneColor(i, this.zones[this.activeSport], this.activeSport);
  }

  /** Color for a zone that belongs to a specific ZoneSystem (used in the coach-system list). */
  getZoneColorForSystem(i: number, sys: ZoneSystem): string {
    return this.zoneCls.getZoneColor(i, sys.zones, sys.sportType);
  }

  getZoneBarFlex(zone: Zone): number {
    return zone.high - zone.low;
  }

  getActualRange(zone: Zone, user: User, sport: Sport): string | null {
    if (sport === 'CYCLING') {
      const ftp = user.ftp;
      if (!ftp) return null;
      const lowW = Math.round((ftp * zone.low) / 100);
      const highW = Math.round((ftp * zone.high) / 100);
      const isLast = zone.high >= 200;
      if (isLast) return `${lowW}W+`;
      if (zone.low === 0) return `0–${highW}W`;
      return `${lowW}–${highW}W`;
    }

    const refPace = sport === 'RUNNING' ? user.functionalThresholdPace : user.criticalSwimSpeed;
    if (!refPace) return null;

    // Lower % = slower (higher seconds). Zone boundaries: slow end = refPace / (low/100), fast end = refPace / (high/100)
    const slowSecs = zone.low === 0 ? null : refPace / (zone.low / 100);
    const fastSecs = refPace / (zone.high / 100);

    if (slowSecs === null) return `< ${this.formatPace(fastSecs)}`;
    return `${this.formatPace(slowSecs)}–${this.formatPace(fastSecs)}`;
  }

  formatPace(totalSeconds: number): string {
    return sharedFormatPace(totalSeconds);
  }

  getActualRangeForSystem(zone: Zone, user: User, sys: ZoneSystem): string | null {
    switch (sys.referenceType) {
      case 'FTP':
        return this.computeWatts(zone, user.ftp);
      case 'VO2MAX_POWER':
        return this.computeWatts(zone, user.vo2maxPower);
      case 'THRESHOLD_PACE':
        return this.computePace(zone, user.functionalThresholdPace);
      case 'CSS':
        return this.computePace(zone, user.criticalSwimSpeed);
      case 'PACE_5K':
        return this.computePace(zone, user.pace5k);
      case 'PACE_10K':
        return this.computePace(zone, user.pace10k);
      case 'PACE_HALF_MARATHON':
        return this.computePace(zone, user.paceHalfMarathon);
      case 'PACE_MARATHON':
        return this.computePace(zone, user.paceMarathon);
      case 'CUSTOM': {
        const val = user.customZoneReferenceValues?.[sys.id!];
        if (!val) return null;
        const unit = sys.referenceUnit || '';
        if (this.isPaceUnit(unit)) {
          return this.computePaceWithUnit(zone, val, this.getPaceSuffix(unit));
        }
        return this.computeCustom(zone, val, unit);
      }
      default:
        return null;
    }
  }

  private computeWatts(zone: Zone, ref: number | undefined): string | null {
    if (!ref) return null;
    const lo = Math.round((ref * zone.low) / 100);
    const hi = Math.round((ref * zone.high) / 100);
    return zone.high >= 200 ? `${lo}W+` : zone.low === 0 ? `0–${hi}W` : `${lo}–${hi}W`;
  }

  private computeCustom(zone: Zone, ref: number, unit: string): string {
    const lo = Math.round((ref * zone.low) / 100);
    const hi = Math.round((ref * zone.high) / 100);
    const u = unit ? ` ${unit}` : '';
    if (zone.high >= 200) return `${lo}${u}+`;
    if (zone.low === 0) return `0–${hi}${u}`;
    return `${lo}–${hi}${u}`;
  }

  private isPaceUnit(unit: string): boolean {
    const lower = unit.toLowerCase();
    return (
      lower.includes('/km') ||
      lower.includes('/100m') ||
      lower.includes('/mi') ||
      lower === 'sec/km' ||
      lower === 'sec/100m' ||
      lower === 'min/km' ||
      lower === 'min/100m'
    );
  }

  private getPaceSuffix(unit: string): string {
    const lower = unit.toLowerCase();
    if (lower.includes('/100m')) return '/100m';
    if (lower.includes('/km')) return '/km';
    if (lower.includes('/mi')) return '/mi';
    return '';
  }

  private computePaceWithUnit(zone: Zone, ref: number, suffix: string): string | null {
    if (!ref) return null;
    const slow = zone.low === 0 ? null : ref / (zone.low / 100);
    const fast = ref / (zone.high / 100);
    if (slow === null) return `< ${this.formatPace(fast)}${suffix}`;
    return `${this.formatPace(slow)}–${this.formatPace(fast)}${suffix}`;
  }

  private computePace(zone: Zone, ref: number | undefined): string | null {
    if (!ref) return null;
    const slow = zone.low === 0 ? null : ref / (zone.low / 100);
    const fast = ref / (zone.high / 100);
    return slow === null
      ? `< ${this.formatPace(fast)}`
      : `${this.formatPace(slow)}–${this.formatPace(fast)}`;
  }

  /** Compute pace range scaled to a given distance (in meters), using compact format */
  private computePaceForDistance(
    zone: Zone,
    refPerKm: number | undefined,
    distanceM: number,
  ): string | null {
    if (!refPerKm) return null;
    const scale = distanceM / 1000;
    const slow = zone.low === 0 ? null : (refPerKm / (zone.low / 100)) * scale;
    const fast = (refPerKm / (zone.high / 100)) * scale;
    if (slow === null) return `< ${formatPaceCompact(fast)}`;
    return `${formatPaceCompact(slow)}–${formatPaceCompact(fast)}`;
  }

  getRunningPaceForDistance(zone: Zone, user: User, distanceM: number): string | null {
    return this.computePaceForDistance(zone, user.functionalThresholdPace, distanceM);
  }

  getRunningPaceForDistanceFromSystem(
    zone: Zone,
    user: User,
    sys: ZoneSystem,
    distanceM: number,
  ): string | null {
    switch (sys.referenceType) {
      case 'THRESHOLD_PACE':
        return this.computePaceForDistance(zone, user.functionalThresholdPace, distanceM);
      case 'VO2MAX_PACE':
        return this.computePaceForDistance(zone, user.vo2maxPace, distanceM);
      case 'PACE_5K':
        return this.computePaceForDistance(zone, user.pace5k, distanceM);
      case 'PACE_10K':
        return this.computePaceForDistance(zone, user.pace10k, distanceM);
      case 'PACE_HALF_MARATHON':
        return this.computePaceForDistance(zone, user.paceHalfMarathon, distanceM);
      case 'PACE_MARATHON':
        return this.computePaceForDistance(zone, user.paceMarathon, distanceM);
      case 'CUSTOM': {
        const unit = sys.referenceUnit || '';
        if (!this.isPaceUnit(unit)) return null;
        const val = user.customZoneReferenceValues?.[sys.id!];
        if (!val) return null;
        const baseDistM = this.getBaseDistanceM(unit);
        const refPerKm = val * (1000 / baseDistM);
        return this.computePaceForDistance(zone, refPerKm, distanceM);
      }
      default:
        return null;
    }
  }

  private getBaseDistanceM(unit: string): number {
    const lower = unit.toLowerCase();
    if (lower.includes('/100m')) return 100;
    if (lower.includes('/mi')) return 1609.34;
    return 1000; // default /km
  }

  getSectionTitle(): string {
    switch (this.activeSport) {
      case 'CYCLING':
        return this.translate.instant('PHYSIOLOGY.ZONE_SECTION_CYCLING');
      case 'RUNNING':
        return this.translate.instant('PHYSIOLOGY.ZONE_SECTION_RUNNING');
      case 'SWIMMING':
        return this.translate.instant('PHYSIOLOGY.ZONE_SECTION_SWIMMING');
    }
  }

  getRefBadge(user: User): string | null {
    switch (this.activeSport) {
      case 'CYCLING':
        return user.ftp ? `FTP: ${user.ftp}W` : null;
      case 'RUNNING':
        return user.functionalThresholdPace
          ? `Threshold: ${this.formatPace(user.functionalThresholdPace)}/km`
          : null;
      case 'SWIMMING':
        return user.criticalSwimSpeed
          ? `CSS: ${this.formatPace(user.criticalSwimSpeed)}/100m`
          : null;
    }
  }

  hasRef(user: User): boolean {
    switch (this.activeSport) {
      case 'CYCLING':
        return !!user.ftp;
      case 'RUNNING':
        return !!user.functionalThresholdPace;
      case 'SWIMMING':
        return !!user.criticalSwimSpeed;
    }
  }

  getEmptyNote(): string {
    switch (this.activeSport) {
      case 'CYCLING':
        return this.translate.instant('PHYSIOLOGY.EMPTY_FTP');
      case 'RUNNING':
        return this.translate.instant('PHYSIOLOGY.EMPTY_THRESHOLD_PACE');
      case 'SWIMMING':
        return this.translate.instant('PHYSIOLOGY.EMPTY_CSS');
    }
  }

  getWkg(user: User): string {
    if (!user.ftp) return '—';
    const weight = user.weightKg ?? null;
    if (!weight) return `— ${this.translate.instant('PHYSIOLOGY.WEIGHT_NOT_SET_SUFFIX')}`;
    return (user.ftp / weight).toFixed(2);
  }

  getEstimatedVo2Max(user: User): string {
    if (!user.ftp) return '—';
    const weight = user.weightKg ?? 70;
    return ((user.ftp / 0.757) * (10.8 / weight)).toFixed(1);
  }

  getSportDistribution(
    sessions: { sportType: string }[],
  ): { sport: string; count: number; pct: number }[] {
    const map = new Map<string, number>();
    for (const s of sessions) map.set(s.sportType, (map.get(s.sportType) ?? 0) + 1);
    return Array.from(map.entries())
      .map(([sport, count]) => ({ sport, count, pct: Math.round((count / sessions.length) * 100) }))
      .sort((a, b) => b.count - a.count);
  }
}
