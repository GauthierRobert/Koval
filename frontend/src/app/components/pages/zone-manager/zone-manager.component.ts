import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { ConnectedPosition } from '@angular/cdk/overlay';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../services/auth.service';
import { DEFAULT_ZONES_BY_SPORT } from '../../../services/default-zones';
import { SportType, ZoneSystem } from '../../../services/zone';
import { ConfirmLeave } from '../../../guards/confirm-leave.guard';
import { ZoneClassificationService } from '../../../services/zone-classification.service';
import { ZoneService } from '../../../services/zone.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { CreateWithAiModalComponent } from '../../shared/create-with-ai-modal/create-with-ai-modal.component';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { IconComponent } from '../../shared/icon/icon.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { SportIconComponent } from '../../shared/sport-icon/sport-icon.component';
import { referenceLabelKey, REFERENCES_BY_SPORT } from './zone-references';
import { replacedDefault } from './zone-system-draft';
import {
  ZoneSaveState,
  ZoneSystemEditorComponent,
} from './zone-system-editor/zone-system-editor.component';

const SPORTS: SportType[] = ['CYCLING', 'RUNNING', 'SWIMMING'];
const MENU_POSITIONS: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
];

/**
 * The coach's zone systems: the list by sport, and the editor of the one that is open. A wide
 * screen opens on a system; a phone shows the list first, then the editor on its own.
 */
@Component({
  selector: 'app-zone-manager',
  standalone: true,
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    TranslatePipe,
    IconComponent,
    SportIconComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    CreateWithAiModalComponent,
    ZoneSystemEditorComponent,
  ],
  templateUrl: './zone-manager.component.html',
  styleUrl: './zone-manager.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'warnUnsaved($event)' },
})
export class ZoneManagerComponent implements OnInit, ConfirmLeave {
  private readonly zoneService = inject(ZoneService);
  private readonly zoneCls = inject(ZoneClassificationService);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly editor = viewChild(ZoneSystemEditorComponent);

  readonly sports = SPORTS;
  readonly menuPositions = MENU_POSITIONS;
  readonly referenceLabelKey = referenceLabelKey;

  /** Null until they are known: a skeleton, or an error when the load failed. */
  readonly systems = signal<ZoneSystem[] | null>(null);
  readonly failed = signal(false);
  readonly groups = computed(() =>
    SPORTS.map((sport) => ({
      sport,
      systems: (this.systems() ?? []).filter((s) => s.sportType === sport),
    })).filter((g) => g.systems.length),
  );

  readonly selected = signal<ZoneSystem | null>(null);
  readonly saveState = signal<ZoneSaveState>('idle');
  readonly saveError = signal<unknown>(null);
  readonly deleting = signal(false);
  readonly aiOpen = signal(false);

  ngOnInit(): void {
    this.load();
  }

  /** Also refreshes the list after a change; systems already on screen stay if that fails. */
  load(): void {
    this.failed.set(false);
    this.zoneService
      .getCoachZoneSystems()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (systems) => {
          this.systems.set(systems);
          if (!this.selected()) this.openFirst();
        },
        error: () => this.failed.set(!this.systems()),
      });
  }

  color(index: number, system: ZoneSystem): string {
    return this.zoneCls.getZoneColor(index, system.zones, system.sportType);
  }

  async select(system: ZoneSystem | null): Promise<void> {
    if (system && system.id === this.selected()?.id) return;
    if (!(await this.canLeaveEditor())) return;
    this.open(system);
    // On a phone the list and the editor replace each other.
    if (!system) this.focusList();
    else if (!isWide()) this.focusEditor();
  }

  /** Starts a system in the editor; it is stored, and athletes see it, once the coach saves it. */
  async create(sport: SportType): Promise<void> {
    if (!(await this.canLeaveEditor())) return;
    this.open({
      name: this.translate.instant('ZONE_MANAGER.SPORT_ZONES_OPTION', {
        sport: this.translate.instant('SPORT.' + sport),
      }),
      coachId: this.auth.currentUser?.id ?? '',
      sportType: sport,
      referenceType: REFERENCES_BY_SPORT[sport][0].value,
      zones: DEFAULT_ZONES_BY_SPORT[sport].map((z) => ({ ...z })),
    });
    this.focusEditor();
  }

  /** A new system was given up: back to the list, or to a system on a wide screen. */
  discardNew(): void {
    this.open(null);
    this.openFirst();
    this.focusList();
  }

  /** The backend also takes the default over from the system that had it. */
  save(draft: ZoneSystem): void {
    this.saveState.set('saving');
    this.saveError.set(null);
    const request = draft.id
      ? this.zoneService.updateZoneSystem(draft.id, draft)
      : this.zoneService.createZoneSystem(draft);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        this.selected.set(saved);
        this.saveState.set('saved');
        this.systems.update((all) => withSystem(all ?? [], saved));
        this.load();
      },
      error: (error: unknown) => {
        this.saveState.set('idle');
        this.saveError.set(error);
      },
    });
  }

  async remove(system: ZoneSystem): Promise<void> {
    const id = system.id;
    if (!id) return;
    const key =
      system.referenceType === 'CUSTOM'
        ? 'ZONE_MANAGER.CONFIRM_DELETE_CUSTOM'
        : 'ZONE_MANAGER.CONFIRM_DELETE';
    const message = this.translate.instant(key, { name: system.name });
    if (!(await this.confirm.ask({ message, danger: true }))) return;
    this.deleting.set(true);
    this.zoneService
      .deleteZoneSystem(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deleting.set(false);
          this.systems.update((all) => (all ?? []).filter((s) => s.id !== id));
          this.open(null);
          this.openFirst();
          this.load();
          this.focusList();
        },
        error: () => this.deleting.set(false),
      });
  }

  onAiCreated(): void {
    this.aiOpen.set(false);
    this.load();
  }

  confirmLeave(): Promise<boolean> {
    return this.canLeaveEditor();
  }

  warnUnsaved(event: BeforeUnloadEvent): void {
    if (this.editor()?.dirty) event.preventDefault();
  }

  private open(system: ZoneSystem | null): void {
    this.selected.set(system);
    this.saveState.set('idle');
    this.saveError.set(null);
  }

  /**
   * A wide screen always shows a system: the cycling default when there is one, which workouts
   * resolve against most often. A phone stays on the list.
   */
  private openFirst(): void {
    if (!isWide()) return;
    const all = this.groups().flatMap((g) => g.systems);
    this.selected.set(all.find((s) => s.defaultForSport) ?? all[0] ?? null);
  }

  private focusEditor(): void {
    afterNextRender(() => this.editor()?.focus(), { injector: this.injector });
  }

  /** The open system in the list, else the first one, else the page title. */
  private focusList(): void {
    afterNextRender(
      () => {
        const page = this.host.nativeElement;
        const target =
          page.querySelector<HTMLElement>('.system[aria-current="true"]') ??
          page.querySelector<HTMLElement>('.system') ??
          page.querySelector<HTMLElement>('.page-title');
        target?.focus();
      },
      { injector: this.injector },
    );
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

function isWide(): boolean {
  return window.matchMedia('(min-width: 769px)').matches;
}

/** The list with `saved` added or updated, and any default it took over given up. */
function withSystem(all: ZoneSystem[], saved: ZoneSystem): ZoneSystem[] {
  const replaced = saved.defaultForSport ? replacedDefault(saved, all)?.id : null;
  const others = all.map((s) =>
    s.id === saved.id ? saved : s.id === replaced ? { ...s, defaultForSport: false } : s,
  );
  return others.includes(saved) ? others : [...others, saved];
}
