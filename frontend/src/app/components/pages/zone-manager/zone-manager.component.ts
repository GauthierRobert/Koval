import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { DEFAULT_ZONES_BY_SPORT } from '../../../services/default-zones';
import { SportType, ZoneSystem } from '../../../services/zone';
import { ZoneClassificationService } from '../../../services/zone-classification.service';
import { ZoneService } from '../../../services/zone.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { CreateWithAiModalComponent } from '../../shared/create-with-ai-modal/create-with-ai-modal.component';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { SportIconComponent } from '../../shared/sport-icon/sport-icon.component';
import { referenceLabelKey, REFERENCES_BY_SPORT } from './zone-references';
import {
  ZoneSaveState,
  ZoneSystemEditorComponent,
} from './zone-system-editor/zone-system-editor.component';

const SPORTS: SportType[] = ['CYCLING', 'RUNNING', 'SWIMMING'];

/**
 * The coach's zone systems: the list by sport, and the editor of the one that is open. A wide
 * screen opens on a system; a phone shows the list first, then the editor on its own.
 */
@Component({
  selector: 'app-zone-manager',
  standalone: true,
  imports: [
    TranslatePipe,
    IconComponent,
    SportIconComponent,
    EmptyStateComponent,
    CreateWithAiModalComponent,
    ZoneSystemEditorComponent,
  ],
  templateUrl: './zone-manager.component.html',
  styleUrl: './zone-manager.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZoneManagerComponent implements OnInit {
  private readonly zoneService = inject(ZoneService);
  private readonly zoneCls = inject(ZoneClassificationService);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly editor = viewChild(ZoneSystemEditorComponent);

  readonly sports = SPORTS;
  readonly referenceLabelKey = referenceLabelKey;

  /** Null until the first load settles, so the list shows a skeleton instead of "no systems". */
  readonly systems = signal<ZoneSystem[] | null>(null);
  readonly groups = computed(() =>
    SPORTS.map((sport) => ({
      sport,
      systems: (this.systems() ?? []).filter((s) => s.sportType === sport),
    })).filter((g) => g.systems.length),
  );

  readonly selected = signal<ZoneSystem | null>(null);
  readonly saveState = signal<ZoneSaveState>('idle');
  readonly deleting = signal(false);
  readonly createMenuOpen = signal(false);
  readonly aiOpen = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.zoneService
      .getCoachZoneSystems()
      .pipe(
        catchError(() => of(this.systems() ?? [])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((systems) => {
        this.systems.set(systems);
        if (!this.selected() && window.matchMedia('(min-width: 769px)').matches) this.openFirst();
      });
  }

  color(index: number, system: ZoneSystem): string {
    return this.zoneCls.getZoneColor(index, system.zones, system.sportType);
  }

  async select(system: ZoneSystem | null): Promise<void> {
    if (system && system.id === this.selected()?.id) return;
    if (!(await this.canLeaveEditor())) return;
    this.selected.set(system);
    this.saveState.set('idle');
  }

  async create(sport: SportType): Promise<void> {
    this.createMenuOpen.set(false);
    const user = this.auth.currentUser;
    if (!user || !(await this.canLeaveEditor())) return;
    this.zoneService
      .createZoneSystem({
        name: this.translate.instant('ZONE_MANAGER.SPORT_ZONES_OPTION', {
          sport: this.translate.instant('SPORT.' + sport),
        }),
        coachId: user.id,
        sportType: sport,
        referenceType: REFERENCES_BY_SPORT[sport][0].value,
        zones: DEFAULT_ZONES_BY_SPORT[sport].map((z) => ({ ...z })),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.systems.update((all) => [...(all ?? []), saved]);
          this.selected.set(saved);
          this.saveState.set('idle');
        },
        error: () => undefined,
      });
  }

  save(draft: ZoneSystem): void {
    const id = draft.id;
    if (!id) return;
    const defaultChanged = !!draft.defaultForSport !== !!this.selected()?.defaultForSport;
    this.saveState.set('saving');
    this.zoneService
      .updateZoneSystem(id, draft)
      .pipe(
        switchMap((updated) =>
          defaultChanged
            ? this.zoneService
                .setDefaultForSport(id, !!draft.defaultForSport)
                .pipe(catchError(() => of(updated)))
            : of(updated),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (saved) => {
          this.selected.set(saved);
          this.saveState.set('saved');
          this.load();
        },
        error: () => this.saveState.set('idle'),
      });
  }

  async remove(system: ZoneSystem): Promise<void> {
    const id = system.id;
    if (!id) return;
    const message = this.translate.instant('ZONE_MANAGER.CONFIRM_DELETE', { name: system.name });
    if (!(await this.confirm.ask({ message, danger: true }))) return;
    this.deleting.set(true);
    this.zoneService
      .deleteZoneSystem(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleting.set(false);
          this.selected.set(null);
          this.saveState.set('idle');
          this.load();
        },
        error: () => this.deleting.set(false),
      });
  }

  onAiCreated(): void {
    this.aiOpen.set(false);
    this.load();
  }

  /** The cycling default when there is one: the system workouts resolve against most often. */
  private openFirst(): void {
    const all = this.groups().flatMap((g) => g.systems);
    this.selected.set(all.find((s) => s.defaultForSport) ?? all[0] ?? null);
  }

  private async canLeaveEditor(): Promise<boolean> {
    if (!this.editor()?.dirty) return true;
    return this.confirm.ask({
      message: this.translate.instant('ZONE_MANAGER.CONFIRM_DISCARD'),
      confirmLabel: this.translate.instant('ZONE_MANAGER.BTN_DISCARD'),
      danger: true,
    });
  }
}
