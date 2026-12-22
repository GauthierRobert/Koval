import { ChangeDetectionStrategy, Component, DestroyRef, DOCUMENT, inject } from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of, Subject } from 'rxjs';
import { catchError, filter, map, scan, startWith, switchMap, tap } from 'rxjs/operators';
import { AnalyticsService, PowerRecord } from '../../../services/analytics.service';
import { AuthService } from '../../../services/auth.service';
import {
  ThresholdHistoryItem,
  ThresholdHistoryService,
} from '../../../services/threshold-history.service';
import { SportType, ZoneSystem } from '../../../services/zone';
import { ZoneService } from '../../../services/zone.service';
import { ConfirmLeave } from '../../../guards/confirm-leave.guard';
import { User } from '../../../models/user.model';
import { formatDayHeader, toDateKey } from '../../../utils/date.utils';
import { LoadState, loadState } from '../../../utils/load-state.util';
import { ZONE_SPORTS, ZonesPanelComponent } from '../../shared/zones-panel/zones-panel.component';
import {
  ftpFromTwentyMinutes,
  shouldSuggestFtp,
} from '../analytics/power-page/power-profile.utils';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { SaveErrorComponent } from '../../shared/save-error/save-error.component';
import { TakeFocusDirective } from '../../shared/take-focus/take-focus.directive';
import { LoadErrorLineComponent } from '../analytics/load-error-line/load-error-line.component';
import { SegmentedComponent, SegmentedOption } from '../../shared/segmented/segmented.component';
import { CpTestComponent } from './cp-test/cp-test.component';
import { ThresholdFieldComponent } from './threshold-field/threshold-field.component';
import { HeartRateFieldsComponent } from './heart-rate-fields/heart-rate-fields.component';
import { ThresholdHistoryComponent } from './threshold-history/threshold-history.component';
import { signUpNote } from './threshold-history/threshold-history.utils';
import {
  THRESHOLD_FIELDS,
  ThresholdProblems,
  thresholdProblems,
  usableDraft,
} from './threshold-problems';
import {
  draftFromUser,
  isDirty,
  ThresholdDraft,
  ThresholdKey,
  toSettings,
  zoneValues,
} from './threshold-draft';
import { customPaceUnit } from '../../shared/zones-panel/zone-range.utils';

type Edits = Partial<Record<ThresholdKey, number | null>> & {
  custom?: Record<string, number | null>;
};
interface SaveState {
  status: 'idle' | 'saving' | 'saved';
  /** Why the last save failed; the values stay on the page. */
  error?: unknown;
}

const IDLE: SaveState = { status: 'idle' };

const RACE_PACES: { key: ThresholdKey; label: string }[] = [
  { key: 'pace5k', label: 'THRESHOLDS.PACE_5K' },
  { key: 'pace10k', label: 'THRESHOLDS.PACE_10K' },
  { key: 'paceHalfMarathon', label: 'THRESHOLDS.PACE_HALF' },
  { key: 'paceMarathon', label: 'THRESHOLDS.PACE_MARATHON' },
];

/**
 * Thresholds & zones: the athlete's reference values per sport on the left, the zones they
 * drive on the right, updated live while editing. Nothing is saved until Save, and Save with a
 * wrong value goes to it instead. Zones are computed from the last good value.
 * `?ftp=292` opens with that FTP proposed (from the Power page's suggestion).
 */
@Component({
  selector: 'app-thresholds-page',
  standalone: true,
  imports: [
    AsyncPipe,
    DecimalPipe,
    TranslatePipe,
    IconComponent,
    SegmentedComponent,
    ZonesPanelComponent,
    ThresholdFieldComponent,
    CpTestComponent,
    HeartRateFieldsComponent,
    ThresholdHistoryComponent,
    LoadErrorComponent,
    LoadErrorLineComponent,
    SaveErrorComponent,
    TakeFocusDirective,
  ],
  templateUrl: './thresholds-page.component.html',
  styleUrl: './thresholds-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'warnUnsaved($event)' },
})
export class ThresholdsPageComponent implements ConfirmLeave {
  private auth = inject(AuthService);
  private zoneService = inject(ZoneService);
  private analytics = inject(AnalyticsService);
  private historyService = inject(ThresholdHistoryService);
  private confirmDialog = inject(ConfirmDialogService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private document = inject(DOCUMENT);

  readonly sports: SegmentedOption<SportType>[] = ZONE_SPORTS.map((sport) => ({
    value: sport,
    label: 'THRESHOLDS.SPORT_' + sport,
  }));
  readonly racePaces = RACE_PACES;

  private readonly sport$ = new BehaviorSubject<SportType>('CYCLING');
  private readonly edits$ = new BehaviorSubject<Edits>(this.initialEdits());
  private readonly save$ = new BehaviorSubject<SaveState>(IDLE);
  /** Save was pressed with a wrong value: every problem shows until they are gone. */
  private readonly reveal$ = new BehaviorSubject(false);
  private dirty = false;

  readonly retrySystems$ = new Subject<void>();
  readonly retryHistory$ = new Subject<void>();

  /** Without the profile there is nothing to edit: saving would clear what could not be read. */
  readonly userFailed$ = this.auth.userFailed$;

  private readonly systems$ = loadState(
    () => this.zoneService.getMyZoneSystems(),
    this.retrySystems$,
  );

  /** Follows the saved profile; what is on screen stays until the new history is there. */
  private readonly history$: Observable<LoadState<ThresholdHistoryItem[]>> = this.auth.user$.pipe(
    filter((user) => !!user),
    switchMap(() => loadState(() => this.historyService.getHistory(), this.retryHistory$)),
    scan((shown, next) => (next.status !== 'ready' && shown.status === 'ready' ? shown : next)),
  );

  private readonly recentBest$ = this.analytics
    .getPowerRecords(this.daysAgo(90), toDateKey(new Date()))
    .pipe(
      map((records: PowerRecord[]) => ftpFromTwentyMinutes(records)),
      catchError(() => of(null)),
      startWith(null),
    );

  readonly vm$ = combineLatest({
    user: this.auth.user$.pipe(filter((user): user is User => !!user)),
    edits: this.edits$,
    sport: this.sport$,
    systemsState: this.systems$,
    history: this.history$,
    recentBest: this.recentBest$,
    save: this.save$,
    reveal: this.reveal$,
  }).pipe(
    map(({ user, edits, sport, systemsState, history, recentBest, save, reveal }) => {
      const systems: ZoneSystem[] = systemsState.data ?? [];
      const saved = draftFromUser(user);
      const draft: ThresholdDraft = {
        ...saved,
        ...edits,
        custom: { ...saved.custom, ...edits.custom },
      };
      const customPaces = new Set(
        systems.filter((s) => s.id && customPaceUnit(s.referenceUnit)).map((s) => s.id!),
      );
      const problems = thresholdProblems(draft, user, customPaces);
      const usable = usableDraft(draft, user, problems);
      const note = (type: ThresholdHistoryItem['type'], value: number | null) =>
        signUpNote(history.data ?? [], type, value);
      const suggested =
        recentBest && shouldSuggestFtp(recentBest.ftp, saved.ftp) && draft.ftp !== recentBest.ftp
          ? {
              ftp: recentBest.ftp,
              date: recentBest.record.date ? formatDayHeader(recentBest.record.date, 'date') : '',
            }
          : null;
      return {
        user,
        draft,
        sport,
        systems,
        systemsFailed: systemsState.status === 'failed',
        history,
        problems,
        hasProblems: Object.keys(problems).length > 0,
        reveal,
        notes: {
          ftp: note('FTP', draft.ftp),
          pace: note('THRESHOLD_PACE', draft.functionalThresholdPace),
          css: note('CSS', draft.criticalSwimSpeed),
        },
        zoneValues: zoneValues(usable),
        customSystems: systems
          .filter((s) => s.referenceType === 'CUSTOM' && s.sportType === sport && s.id)
          .map((s) => ({
            id: s.id!,
            label: s.referenceName || s.name,
            unit: s.referenceUnit || '',
            kind: customPaceUnit(s.referenceUnit) ? ('pace' as const) : ('number' as const),
          })),
        dirty: isDirty(draft, user),
        save,
        suggested,
        wkg: usable.ftp && usable.weightKg ? usable.ftp / usable.weightKg : null,
        vo2max: usable.ftp ? ((usable.ftp / 0.757) * 10.8) / (usable.weightKg || 70) : null,
      };
    }),
    // Read by the "leave without saving?" questions, which the browser asks synchronously.
    tap((vm) => (this.dirty = vm.dirty)),
  );

  selectSport(sport: SportType): void {
    this.sport$.next(sport);
  }

  set(key: ThresholdKey, value: number | null): void {
    this.edits$.next({ ...this.edits$.value, [key]: value });
    this.save$.next(IDLE);
  }

  setCustom(id: string, value: number | null): void {
    const edits = this.edits$.value;
    this.edits$.next({ ...edits, custom: { ...edits.custom, [id]: value } });
    this.save$.next(IDLE);
  }

  customKey(id: string): `custom:${string}` {
    return `custom:${id}`;
  }

  /** The test's critical power becomes the FTP being edited; the zones move at once. */
  useAsFtp(watts: number): void {
    this.set('ftp', watts);
    const box = this.document.getElementById('ref-ftp');
    box?.scrollIntoView({ block: 'center' });
    box?.focus({ preventScroll: true });
  }

  revert(): void {
    this.edits$.next({});
    this.save$.next(IDLE);
    this.reveal$.next(false);
    // The bar with the button that was pressed goes away.
    this.document.getElementById('thresholds-title')?.focus({ preventScroll: true });
  }

  retryUser(): void {
    this.auth.retryUser();
  }

  save(draft: ThresholdDraft, user: User, problems: ThresholdProblems): void {
    if (this.save$.value.status === 'saving') return;
    if (Object.keys(problems).length) {
      this.reveal$.next(true);
      this.goToFirstProblem(problems);
      return;
    }
    this.save$.next({ status: 'saving' });
    this.auth
      // The backend replaces every setting: hand back the one this page does not show.
      .updateSettings({ ...toSettings(draft), aiPrePrompt: user.aiPrePrompt })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.edits$.next({});
          this.reveal$.next(false);
          this.save$.next({ status: 'saved' });
        },
        error: (error: unknown) => this.save$.next({ status: 'idle', error }),
      });
  }

  confirmLeave(): boolean | Promise<boolean> {
    if (!this.dirty) return true;
    return this.confirmDialog.ask({
      message: this.translate.instant('THRESHOLDS.LEAVE_CONFIRM') as string,
      confirmLabel: this.translate.instant('COMMON.LEAVE') as string,
      danger: true,
    });
  }

  warnUnsaved(event: BeforeUnloadEvent): void {
    if (this.dirty) event.preventDefault();
  }

  /** Opens the sport and the section holding the first wrong value, and puts the cursor in it. */
  private goToFirstProblem(problems: ThresholdProblems): void {
    const sport = this.sport$.value;
    const wrong = THRESHOLD_FIELDS.filter((f) => problems[f.key]);
    const field = wrong.find((f) => !f.sport || f.sport === sport) ?? wrong[0];
    const custom = Object.keys(problems).find((key) => key.startsWith('custom:'));
    const id = field?.id ?? `ref-custom-${custom?.slice('custom:'.length)}`;
    if (field?.sport) this.selectSport(field.sport);
    // The other sport's fields are on the page after the next render.
    setTimeout(() => {
      const box = this.document.getElementById(id);
      const fold = box?.closest('details');
      if (fold) fold.open = true;
      box?.scrollIntoView({ block: 'center' });
      box?.focus({ preventScroll: true });
    });
  }

  private initialEdits(): Edits {
    const ftp = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('ftp'));
    return ftp > 0 && ftp < 1000 ? { ftp: Math.round(ftp) } : {};
  }

  private daysAgo(n: number): string {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return toDateKey(d);
  }
}
