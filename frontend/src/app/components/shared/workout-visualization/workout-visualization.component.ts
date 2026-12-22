import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Input,
  OnChanges,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  distinctUntilChanged,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
} from 'rxjs';
import { TrainingService } from '../../../services/training.service';
import {
  flattenElements,
  hasDurationEstimate,
  Training,
  WorkoutBlock,
} from '../../../models/training.model';
import {
  formatBlockDuration,
  formatTotalSeconds,
  sportColorFor,
  sportUnitFor,
  trainingTypeColorFor,
} from './workout-visualization.utils';
import { WorkoutExecutionService } from '../../../services/workout-execution.service';
import { ExportService } from '../../../services/export.service';
import { TrainingActionModalComponent } from '../training-action-modal/training-action-modal.component';
import { WorkoutSheetService } from '../workout-sheet/workout-sheet.service';
import { WorkoutSheetSummaryComponent } from '../workout-sheet/workout-sheet-summary/workout-sheet-summary.component';
import { WorkoutSheetSetsComponent } from '../workout-sheet/workout-sheet-sets/workout-sheet-sets.component';
import { WorkoutChartBarComponent } from './workout-chart-bar/workout-chart-bar.component';
import { IconComponent } from '../icon/icon.component';
import { SportIconComponent } from '../sport-icon/sport-icon.component';
import { FavoriteStarComponent } from '../favorite-star/favorite-star.component';
import { TrainingTagEditorComponent } from '../training-tag-editor/training-tag-editor.component';
import { AuthService } from '../../../services/auth.service';
import { NolioSyncService } from '../../../services/nolio-sync.service';
import { DurationEstimationService } from '../../../services/duration-estimation.service';
import { ZoneService } from '../../../services/zone.service';
import { ZoneSystem } from '../../../services/zone';
import { normalizeSport } from '../block-helpers/block-helpers';
import { ZoneClassificationService } from '../../../services/zone-classification.service';
import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';
import {
  LibraryProviderId,
  libraryProviders,
  SYNC_PROVIDER_NAMES,
  WorkoutSyncService,
} from '../../../services/workout-sync.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

export interface ZoneRepartitionEntry {
  label: string;
  color: string;
  seconds: number;
  percentage: number;
}

/** Duration + zone-distribution summary, derived from the training and its zone system. */
export interface WorkoutVizStats {
  totalDuration: string;
  zoneRepartition: ZoneRepartitionEntry[];
}

@Component({
  selector: 'app-workout-visualization',
  standalone: true,
  imports: [
    CommonModule,
    TrainingActionModalComponent,
    TranslatePipe,
    WorkoutSheetSummaryComponent,
    WorkoutSheetSetsComponent,
    WorkoutChartBarComponent,
    FavoriteStarComponent,
    IconComponent,
    SportIconComponent,
    TrainingTagEditorComponent,
    CdkConnectedOverlay,
    CdkOverlayOrigin,
  ],
  templateUrl: './workout-visualization.component.html',
  styleUrl: './workout-visualization.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutVisualizationComponent implements OnChanges {
  @Input() training: Training | null = null;
  @Input() compact = false;
  private trainingService = inject(TrainingService);
  private executionService = inject(WorkoutExecutionService);
  private authService = inject(AuthService);
  nolioSync = inject(NolioSyncService);
  private durationService = inject(DurationEstimationService);
  private zoneService = inject(ZoneService);
  private zoneCls = inject(ZoneClassificationService);
  private sheetService = inject(WorkoutSheetService);
  private confirmDialog = inject(ConfirmDialogService);
  private workoutSync = inject(WorkoutSyncService);

  private router = inject(Router);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  private readonly training$ = new BehaviorSubject<Training | null>(null);

  /** Zone system referenced by the training (null when none or when loading fails). */
  readonly zoneSystem$: Observable<ZoneSystem | null> = this.training$.pipe(
    map((t) => t?.zoneSystemId ?? null),
    distinctUntilChanged(),
    switchMap((id) =>
      id
        ? this.zoneService
            .getZoneSystemById(id)
            // HTTP errors are surfaced by the error interceptor; fall back to default zones.
            .pipe(catchError(() => of(null)))
        : of(null),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly stats$: Observable<WorkoutVizStats> = combineLatest([
    this.training$,
    this.zoneSystem$,
  ]).pipe(
    map(([training, zoneSystem]) => ({
      totalDuration: formatTotalSeconds(this.numericalTotalDuration(training, zoneSystem)),
      zoneRepartition: this.zoneRepartition(training, zoneSystem),
    })),
  );

  /** Sport-aware read model: headline numbers, split bar and set sheet. */
  readonly sheet$ = this.sheetService.sheetFor$(this.training$, this.zoneSystem$);

  ngOnChanges() {
    this.training$.next(this.training);
    this.nolioStatus.set(null);
  }
  user$ = this.authService.user$;
  isExportDropdownOpen = false;
  isScheduleModalOpen = false;
  /** Apps the workout can be sent to as is, without planning it ("Send to …" menu items). */
  readonly sendProviders$ = combineLatest([this.user$, this.training$]).pipe(
    map(([user, training]) => libraryProviders(user, training?.sportType)),
  );
  /** App the workout is being sent to. */
  readonly sendingTo = signal<LibraryProviderId | null>(null);
  readonly providerNames = SYNC_PROVIDER_NAMES;
  /** Nolio sync status returned by the last push (null: read it from the training input). */
  readonly nolioStatus = signal<Pick<Training, 'nolioSyncStatus' | 'nolioSyncError'> | null>(null);
  displayUnit: 'PERCENT' | 'ABSOLUTE' = 'PERCENT'; // Default to %

  get displayBlocks(): WorkoutBlock[] {
    return this.training?.blocks ?? [];
  }

  /** Flat list for chart, metrics, zone distribution. */
  get displayFlatBlocks(): WorkoutBlock[] {
    return flattenElements(this.displayBlocks);
  }

  isOwner(): boolean {
    const user = this.authService.currentUser;
    return !!user && !!this.training && this.training.createdBy === user.id;
  }

  /** Rides and runs split by zone (shown under the chart); swims by stroke and bricks by leg. */
  splitByZone(): boolean {
    const sport = this.training?.sportType;
    return sport !== 'SWIMMING' && sport !== 'BRICK';
  }

  readonly duplicating = signal(false);

  /** Copy the workout into the user's library and open the copy in the builder. */
  duplicateAndEdit(): void {
    this.closeMoreMenu();
    if (!this.training?.id || this.duplicating()) return;
    this.duplicating.set(true);
    this.trainingService
      .duplicateTraining(this.training.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (copy) => {
          this.duplicating.set(false);
          this.router.navigate(['/trainings', copy.id, 'edit']);
        },
        error: () => this.duplicating.set(false), // surfaced by the error interceptor
      });
  }

  async deleteTraining(): Promise<void> {
    const id = this.training?.id;
    if (!id) return;
    this.closeMoreMenu();
    const message = this.translate.instant('WORKOUT_VIZ.CONFIRM_DELETE', {
      title: this.training?.title,
    });
    const confirmLabel = this.translate.instant('COMMON.DELETE');
    if (!(await this.confirmDialog.ask({ message, confirmLabel, danger: true }))) return;
    this.trainingService
      .deleteTraining(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.trainingService.selectTraining(null);
          this.router.navigate(['/trainings']);
        },
        error: () => undefined, // surfaced by the error interceptor
      });
  }

  enterEditMode(): void {
    if (this.training?.id) {
      this.router.navigate(['/trainings', this.training.id, 'edit']);
    }
  }

  onToggleFavorite(): void {
    if (!this.training?.id) return;
    this.trainingService
      .toggleFavorite(this.training.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined }); // errors surfaced by the error interceptor
  }

  onTagsChange(tags: string[]): void {
    if (!this.training?.id) return;
    this.trainingService
      .updateTrainingTags(this.training.id, tags)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined }); // errors surfaced by the error interceptor
  }

  hasReferenceValue(): boolean {
    if (!this.training) return false;
    const user = this.authService.currentUser;
    if (this.training.sportType === 'CYCLING') return !!user?.ftp;
    if (this.training.sportType === 'RUNNING') return !!user?.functionalThresholdPace;
    if (this.training.sportType === 'SWIMMING') return !!user?.criticalSwimSpeed;
    return false;
  }

  setDisplayUnit(unit: 'PERCENT' | 'ABSOLUTE'): void {
    this.displayUnit = unit === 'ABSOLUTE' && this.hasReferenceValue() ? 'ABSOLUTE' : 'PERCENT';
  }

  /** Suffix of the sport-aware chart title/subtitle i18n keys (CHART_TITLE_CYCLING, ...). */
  chartSportKey(): 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK' {
    const sport = this.training?.sportType;
    return sport === 'RUNNING' || sport === 'SWIMMING' || sport === 'BRICK' ? sport : 'CYCLING';
  }

  openScheduleModal() {
    this.isScheduleModalOpen = true;
  }

  /** Puts the workout in the app's own library, without planning it. */
  sendToApp(provider: LibraryProviderId): void {
    this.closeMoreMenu();
    if (!this.training?.id || this.sendingTo()) return;
    this.sendingTo.set(provider);
    this.workoutSync
      .sendToLibrary(this.training.id, provider)
      .pipe(
        finalize(() => this.sendingTo.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ error: () => undefined }); // surfaced by the error interceptor
  }

  closeScheduleModal(): void {
    this.isScheduleModalOpen = false;
  }

  startWorkout() {
    if (this.training) {
      this.executionService.startWorkout(this.training);
    }
  }

  isDurationEstimated(): boolean {
    return this.training ? hasDurationEstimate(this.training) : false;
  }

  formatDuration(seconds: number | undefined): string {
    return formatBlockDuration(seconds);
  }

  getSportColor(): string {
    return sportColorFor(this.training);
  }
  getTrainingTypeColor(): string {
    return trainingTypeColorFor(this.training);
  }
  getSportUnit(): string {
    return sportUnitFor(this.training);
  }

  readonly morePositions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -6 },
  ];

  closeMoreMenu(): void {
    this.isExportDropdownOpen = false;
  }

  toggleMoreMenu(): void {
    this.isExportDropdownOpen = !this.isExportDropdownOpen;
  }

  /**
   * Closes the menu on a click outside it. A click on the ⋯ button itself is left to
   * toggleMoreMenu, otherwise it would close here and reopen there.
   */
  onMoreOutsideClick(event: MouseEvent, origin: HTMLElement): void {
    if (event.target instanceof Node && origin.contains(event.target)) return;
    this.closeMoreMenu();
  }

  exportToZwift(): void {
    if (!this.training) return;
    this.closeMoreMenu();
    this.exportService.exportToZwift(this.training);
  }

  exportToJSON(): void {
    if (!this.training) return;
    this.closeMoreMenu();
    this.exportService.exportToJSON(this.training);
  }

  pushToNolio(): void {
    if (!this.training) return;
    this.closeMoreMenu();
    this.nolioSync
      .pushTraining(this.training.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          if (this.training) {
            this.training.nolioWorkoutId = updated.nolioWorkoutId;
            this.training.nolioSyncStatus = updated.nolioSyncStatus;
            this.training.nolioLastSyncedAt = updated.nolioLastSyncedAt;
            this.training.nolioSyncError = updated.nolioSyncError;
            this.nolioStatus.set({
              nolioSyncStatus: updated.nolioSyncStatus,
              nolioSyncError: updated.nolioSyncError,
            });
          }
        },
        error: () => undefined, // errors surfaced by the error interceptor
      });
  }

  canPushToNolio(): boolean {
    const user = this.authService.currentUser;
    return !!user?.linkedAccounts?.nolioWrite && this.isOwner();
  }

  private exportService = inject(ExportService);

  private estimatedBlockDuration(
    block: WorkoutBlock,
    training: Training,
    zoneSystem: ZoneSystem | null,
  ): number {
    return this.durationService.estimateDuration(block, training, zoneSystem);
  }

  private numericalTotalDuration(training: Training | null, zoneSystem: ZoneSystem | null): number {
    if (!training) return 0;
    if (training.estimatedDurationSeconds) return training.estimatedDurationSeconds;
    return flattenElements(training.blocks ?? []).reduce(
      (acc, b) => acc + this.estimatedBlockDuration(b, training, zoneSystem),
      0,
    );
  }

  private blockZoneName(
    block: WorkoutBlock,
    training: Training,
    zoneSystem: ZoneSystem | null,
  ): string {
    if (block.zoneTarget) return block.zoneTarget.toUpperCase();

    const intensity =
      block.type === 'RAMP'
        ? ((block.intensityStart || 0) + (block.intensityEnd || 0)) / 2
        : block.intensityTarget || 0;

    if (zoneSystem) {
      const zi = this.zoneCls.classifyZone(intensity, zoneSystem.zones);
      const zone = zoneSystem.zones[zi];
      if (zone) return zone.label.toUpperCase();
    }

    const sport = normalizeSport(training.sportType);
    const defaultZones = this.zoneCls.defaultZonesBySport[sport];
    const zi = this.zoneCls.classifyZone(intensity, defaultZones);
    return defaultZones[zi]?.label.toUpperCase() ?? 'Z1';
  }

  private zoneRepartition(
    training: Training | null,
    zoneSystem: ZoneSystem | null,
  ): ZoneRepartitionEntry[] {
    if (!training) return [];

    const sport = normalizeSport(training.sportType);
    const zones = zoneSystem?.zones ?? this.zoneCls.defaultZonesBySport[sport];
    const zoneMap = new Map<string, number>();
    let totalSeconds = 0;

    for (const block of flattenElements(training.blocks ?? [])) {
      if (block.type === 'PAUSE' || block.type === 'TRANSITION') continue;
      const dur = this.estimatedBlockDuration(block, training, zoneSystem);
      if (dur <= 0) continue;
      const zone = this.blockZoneName(block, training, zoneSystem);
      zoneMap.set(zone, (zoneMap.get(zone) || 0) + dur);
      totalSeconds += dur;
    }

    if (totalSeconds === 0) return [];

    // Sort by zone label
    const sorted = [...zoneMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    return sorted.map(([label, seconds]) => {
      const zi = zones.findIndex((z) => z.label.toUpperCase() === label);
      return {
        label,
        color: zi >= 0 ? this.zoneCls.getZoneColor(zi, zones, sport) : '#636e72',
        seconds,
        percentage: Math.round((seconds / totalSeconds) * 100),
      };
    });
  }
}
