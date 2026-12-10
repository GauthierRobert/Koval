import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  OnInit,
  Output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest } from 'rxjs';
import { map } from 'rxjs/operators';
import { Router } from '@angular/router';
import { ZoneService } from '../../../services/zone.service';
import { ZoneClassificationService } from '../../../services/zone-classification.service';
import { DEFAULT_ZONES_BY_SPORT } from '../../../services/default-zones';
import { AuthService } from '../../../services/auth.service';
import { SportType, Zone, ZoneReferenceType, ZoneSystem } from '../../../services/zone';
import { defaultHeartRateZones, isHeartRateReference } from './heart-rate-zones';
import { SportIconComponent } from '../../shared/sport-icon/sport-icon.component';
import { CreateWithAiModalComponent } from '../../shared/create-with-ai-modal/create-with-ai-modal.component';
import { ActionResult } from '../../../services/ai-action.service';

import { IconComponent } from '../../shared/icon/icon.component';

@Component({
  selector: 'app-zone-manager',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    FormsModule,
    TranslatePipe,
    SportIconComponent,
    CreateWithAiModalComponent,
  ],
  templateUrl: './zone-manager.component.html',
  styleUrls: ['./zone-manager.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZoneManagerComponent implements OnInit {
  @Input() embedded = false;
  @Output() closed = new EventEmitter<void>();

  private zoneService = inject(ZoneService);
  private zoneCls = inject(ZoneClassificationService);
  private authService = inject(AuthService);
  private router = inject(Router);
  private translate = inject(TranslateService);

  /** Null until the first load settles, so the list shows a skeleton instead of "no systems". */
  private zoneSystemsSubject = new BehaviorSubject<ZoneSystem[] | null>(null);
  private sportFilterSubject = new BehaviorSubject<SportType | null>(null);

  zoneSystems$ = this.zoneSystemsSubject.asObservable();
  filteredSystems$ = combineLatest([this.zoneSystemsSubject, this.sportFilterSubject]).pipe(
    map(([systems, filter]) =>
      systems && filter ? systems.filter((s) => s.sportType === filter) : systems,
    ),
  );

  get activeSportFilter(): SportType | null {
    return this.sportFilterSubject.value;
  }

  readonly selectedSystem = signal<ZoneSystem | null>(null);
  /**
   * Edited field by field through ngModel, so it stays a plain object. Every async write to it
   * also sets one of the signals below, which refreshes the view.
   */
  editingSystem: ZoneSystem | null = null;
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly deleting = signal(false);
  readonly showCreateMenu = signal(false);
  showAiModal = false;

  sportTypes: SportType[] = ['CYCLING', 'RUNNING', 'SWIMMING'];

  get referenceTypesBySport(): Record<SportType, { value: ZoneReferenceType; label: string }[]> {
    const heartRate: { value: ZoneReferenceType; label: string }[] = [
      {
        value: 'THRESHOLD_HR',
        label: this.translate.instant('ZONE_MANAGER.REF_THRESHOLD_HR_LABEL'),
      },
      { value: 'MAX_HR', label: this.translate.instant('ZONE_MANAGER.REF_MAX_HR_LABEL') },
    ];
    return {
      CYCLING: [
        { value: 'FTP', label: this.translate.instant('ZONE_MANAGER.REF_FTP_LABEL') },
        {
          value: 'VO2MAX_POWER',
          label: this.translate.instant('ZONE_MANAGER.REF_VO2MAX_POWER_LABEL'),
        },
        ...heartRate,
        { value: 'CUSTOM', label: this.translate.instant('ZONE_MANAGER.REF_CUSTOM_LABEL') },
      ],
      RUNNING: [
        {
          value: 'THRESHOLD_PACE',
          label: this.translate.instant('ZONE_MANAGER.REF_THRESHOLD_PACE_LABEL'),
        },
        {
          value: 'VO2MAX_PACE',
          label: this.translate.instant('ZONE_MANAGER.REF_VO2MAX_PACE_LABEL'),
        },
        { value: 'PACE_5K', label: this.translate.instant('ZONE_MANAGER.REF_PACE_5K_LABEL') },
        { value: 'PACE_10K', label: this.translate.instant('ZONE_MANAGER.REF_PACE_10K_LABEL') },
        {
          value: 'PACE_HALF_MARATHON',
          label: this.translate.instant('ZONE_MANAGER.REF_PACE_HALF_MARATHON_LABEL'),
        },
        {
          value: 'PACE_MARATHON',
          label: this.translate.instant('ZONE_MANAGER.REF_PACE_MARATHON_LABEL'),
        },
        ...heartRate,
        { value: 'CUSTOM', label: this.translate.instant('ZONE_MANAGER.REF_CUSTOM_LABEL') },
      ],
      SWIMMING: [
        { value: 'CSS', label: this.translate.instant('ZONE_MANAGER.REF_CSS_LABEL') },
        ...heartRate,
        { value: 'CUSTOM', label: this.translate.instant('ZONE_MANAGER.REF_CUSTOM_LABEL') },
      ],
    };
  }

  /** Starting zones of a new system: Koval's defaults (`default-zones.json`), copied before editing. */
  readonly defaultZonesBySport = DEFAULT_ZONES_BY_SPORT;

  ngOnInit() {
    this.loadZoneSystems();
  }

  loadZoneSystems() {
    this.zoneService.getCoachZoneSystems().subscribe({
      next: (systems) => this.zoneSystemsSubject.next(systems),
      error: (err) => {
        console.error('Failed to load zone systems', err);
        this.zoneSystemsSubject.next(this.zoneSystemsSubject.value ?? []);
      },
    });
  }

  /** Human label for a system's reference (e.g. 'Threshold pace' instead of THRESHOLD_PACE). */
  referenceLabel(system: ZoneSystem): string {
    const match = (this.referenceTypesBySport[system.sportType] || []).find(
      (r) => r.value === system.referenceType,
    );
    return match?.label ?? system.referenceType;
  }

  get availableReferenceTypes(): { value: ZoneReferenceType; label: string }[] {
    if (!this.editingSystem) return [];
    return this.referenceTypesBySport[this.editingSystem.sportType] || [];
  }

  /** Switching between a heart-rate reference and a power/pace one loads matching default zones. */
  onReferenceTypeChange(type: ZoneReferenceType): void {
    const sys = this.editingSystem;
    if (!sys) return;
    const crossesKind = isHeartRateReference(sys.referenceType) !== isHeartRateReference(type);
    sys.referenceType = type;
    if (!crossesKind) return;
    sys.zones = isHeartRateReference(type)
      ? defaultHeartRateZones(sys.sportType, type)
      : this.defaultZonesBySport[sys.sportType].map((z) => ({ ...z }));
  }

  setSportFilter(sport: SportType | null) {
    this.sportFilterSubject.next(this.sportFilterSubject.value === sport ? null : sport);
  }

  createNewSystem(sport: SportType) {
    const user = this.authService.currentUser;
    if (!user) return;

    const defaultRef: Record<SportType, ZoneReferenceType> = {
      CYCLING: 'FTP',
      RUNNING: 'THRESHOLD_PACE',
      SWIMMING: 'CSS',
    };

    const newSystem: ZoneSystem = {
      name: this.translate.instant('ZONE_MANAGER.SPORT_ZONES_OPTION', {
        sport: this.getSportLabel(sport),
      }),
      coachId: user.id,
      sportType: sport,
      referenceType: defaultRef[sport],
      zones: this.defaultZonesBySport[sport].map((z) => ({ ...z })),
    };

    this.zoneService.createZoneSystem(newSystem).subscribe({
      next: (saved) => {
        this.zoneSystemsSubject.next([...(this.zoneSystemsSubject.value ?? []), saved]);
        this.selectSystem(saved);
        this.showCreateMenu.set(false);
      },
      error: (err) => console.error('Failed to create zone system', err),
    });
  }

  selectSystem(system: ZoneSystem) {
    this.selectedSystem.set(system);
    this.editingSystem = { ...system, zones: system.zones.map((z) => ({ ...z })) };
    this.saved.set(false);
  }

  deselectSystem() {
    this.selectedSystem.set(null);
    this.editingSystem = null;
  }

  saveSystem() {
    if (!this.editingSystem?.id) return;
    this.saving.set(true);
    this.saved.set(false);

    const defaultChanged =
      this.editingSystem.defaultForSport !== this.selectedSystem()?.defaultForSport;

    this.zoneService.updateZoneSystem(this.editingSystem.id, this.editingSystem).subscribe({
      next: (updated) => {
        const finalize = (final: ZoneSystem) => {
          const systems = this.zoneSystemsSubject.value ?? [];
          const index = systems.findIndex((s) => s.id === final.id);
          if (index !== -1) {
            const next = [...systems];
            next[index] = final;
            this.zoneSystemsSubject.next(next);
          }
          this.selectedSystem.set(final);
          this.editingSystem = { ...final, zones: final.zones.map((z) => ({ ...z })) };
          this.saving.set(false);
          this.saved.set(true);
          this.loadZoneSystems();
          setTimeout(() => this.saved.set(false), 2500);
        };

        if (defaultChanged && updated.id) {
          this.zoneService.setDefaultForSport(updated.id, !!updated.defaultForSport).subscribe({
            next: (defaultUpdated) => finalize(defaultUpdated),
            error: () => finalize(updated),
          });
        } else {
          finalize(updated);
        }
      },
      error: (err) => {
        console.error('Failed to save zone system', err);
        this.saving.set(false);
      },
    });
  }

  deleteSystem() {
    const id = this.selectedSystem()?.id;
    if (!id) return;
    this.deleting.set(true);

    this.zoneService.deleteZoneSystem(id).subscribe({
      next: () => {
        this.zoneSystemsSubject.next(
          (this.zoneSystemsSubject.value ?? []).filter((s) => s.id !== id),
        );
        this.selectedSystem.set(null);
        this.editingSystem = null;
        this.deleting.set(false);
      },
      error: (err) => {
        console.error('Failed to delete zone system', err);
        this.deleting.set(false);
      },
    });
  }

  addZone() {
    if (!this.editingSystem) return;
    const lastZone = this.editingSystem.zones[this.editingSystem.zones.length - 1];
    this.editingSystem.zones.push({
      label: `Z${this.editingSystem.zones.length + 1}`,
      low: lastZone ? lastZone.high + 1 : 0,
      high: lastZone ? lastZone.high + 20 : 50,
      description: '',
    });
  }

  removeZone(index: number) {
    if (!this.editingSystem) return;
    this.editingSystem.zones.splice(index, 1);
  }

  getZoneColor(index: number): string {
    return this.zoneCls.getZoneColor(
      index,
      this.editingSystem?.zones,
      this.editingSystem?.sportType ?? 'CYCLING',
    );
  }

  /** Color for a zone inside a system card in the list (not the currently-edited one). */
  getZoneColorForSystem(index: number, sys: ZoneSystem): string {
    return this.zoneCls.getZoneColor(index, sys.zones, sys.sportType);
  }

  getZoneWidth(zone: Zone): number {
    const maxHigh = this.editingSystem
      ? Math.max(...this.editingSystem.zones.map((z) => z.high), 100)
      : 100;
    return Math.max(((zone.high - zone.low) / maxHigh) * 100, 8);
  }

  getSportLabel(sport: SportType): string {
    return this.translate.instant('SPORT.' + sport);
  }

  getDefaultUnit(referenceType: ZoneReferenceType): string {
    switch (referenceType) {
      case 'FTP':
      case 'VO2MAX_POWER':
        return this.translate.instant('ZONE_MANAGER.UNIT_WATTS');
      case 'THRESHOLD_PACE':
      case 'VO2MAX_PACE':
      case 'PACE_5K':
      case 'PACE_10K':
      case 'PACE_HALF_MARATHON':
      case 'PACE_MARATHON':
        return this.translate.instant('ZONE_MANAGER.UNIT_MIN_PER_KM');
      case 'CSS':
        return this.translate.instant('ZONE_MANAGER.UNIT_MIN_PER_100M');
      case 'THRESHOLD_HR':
      case 'MAX_HR':
        return this.translate.instant('ZONE_MANAGER.UNIT_BPM');
      default:
        return '';
    }
  }

  onAiZoneCreated(_result: ActionResult): void {
    this.showAiModal = false;
    this.loadZoneSystems();
  }

  goToAthletes() {
    this.router.navigate(['/coach']);
  }

  trackByIndex(index: number): number {
    return index;
  }
}
