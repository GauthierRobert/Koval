import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, of } from 'rxjs';
import { catchError, map, startWith } from 'rxjs/operators';
import { AnalyticsService, PowerRecord } from '../../../services/analytics.service';
import { AuthService } from '../../../services/auth.service';
import { SportType, ZoneSystem } from '../../../services/zone';
import { ZoneService } from '../../../services/zone.service';
import { toDateKey } from '../../../utils/date.utils';
import { uiLocale } from '../../../utils/locale.util';
import { ZONE_SPORTS, ZonesPanelComponent } from '../../shared/zones-panel/zones-panel.component';
import {
  ftpFromTwentyMinutes,
  shouldSuggestFtp,
} from '../analytics/power-page/power-profile.utils';
import { IconComponent } from '../../shared/icon/icon.component';
import { SegmentedComponent, SegmentedOption } from '../../shared/segmented/segmented.component';
import { CpTestComponent } from './cp-test/cp-test.component';
import { ThresholdFieldComponent } from './threshold-field/threshold-field.component';
import { HeartRateFieldsComponent } from './heart-rate-fields/heart-rate-fields.component';
import { ThresholdHistoryComponent } from './threshold-history/threshold-history.component';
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
type SaveState = 'idle' | 'saving' | 'saved';

const RACE_PACES: { key: ThresholdKey; label: string }[] = [
  { key: 'pace5k', label: 'THRESHOLDS.PACE_5K' },
  { key: 'pace10k', label: 'THRESHOLDS.PACE_10K' },
  { key: 'paceHalfMarathon', label: 'THRESHOLDS.PACE_HALF' },
  { key: 'paceMarathon', label: 'THRESHOLDS.PACE_MARATHON' },
];

/**
 * Thresholds & zones: the athlete's reference values per sport on the left, the zones they
 * drive on the right, updated live while editing. Nothing is saved until Save.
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
  ],
  templateUrl: './thresholds-page.component.html',
  styleUrl: './thresholds-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThresholdsPageComponent {
  private auth = inject(AuthService);
  private zoneService = inject(ZoneService);
  private analytics = inject(AnalyticsService);
  private destroyRef = inject(DestroyRef);

  readonly sports: SegmentedOption<SportType>[] = ZONE_SPORTS.map((sport) => ({
    value: sport,
    label: 'THRESHOLDS.SPORT_' + sport,
  }));
  readonly racePaces = RACE_PACES;

  private readonly sport$ = new BehaviorSubject<SportType>('CYCLING');
  private readonly edits$ = new BehaviorSubject<Edits>(this.initialEdits());
  private readonly save$ = new BehaviorSubject<SaveState>('idle');

  private readonly systems$ = this.zoneService.getMyZoneSystems().pipe(
    catchError(() => of([] as ZoneSystem[])),
    startWith([] as ZoneSystem[]),
  );

  private readonly recentBest$ = this.analytics
    .getPowerRecords(this.daysAgo(90), toDateKey(new Date()))
    .pipe(
      map((records: PowerRecord[]) => ftpFromTwentyMinutes(records)),
      catchError(() => of(null)),
      startWith(null),
    );

  readonly vm$ = combineLatest({
    user: this.auth.user$,
    edits: this.edits$,
    sport: this.sport$,
    systems: this.systems$,
    recentBest: this.recentBest$,
    save: this.save$,
  }).pipe(
    map(({ user, edits, sport, systems, recentBest, save }) => {
      const saved = draftFromUser(user);
      const draft: ThresholdDraft = {
        ...saved,
        ...edits,
        custom: { ...saved.custom, ...edits.custom },
      };
      const suggested =
        recentBest && shouldSuggestFtp(recentBest.ftp, saved.ftp) && draft.ftp !== recentBest.ftp
          ? {
              ftp: recentBest.ftp,
              date: recentBest.record.date
                ? new Date(recentBest.record.date + 'T12:00:00').toLocaleDateString(uiLocale(), {
                    day: 'numeric',
                    month: 'short',
                  })
                : '',
            }
          : null;
      return {
        draft,
        sport,
        systems,
        zoneValues: zoneValues(draft),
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
        wkg: draft.ftp && draft.weightKg ? draft.ftp / draft.weightKg : null,
        vo2max: draft.ftp ? ((draft.ftp / 0.757) * 10.8) / (draft.weightKg || 70) : null,
      };
    }),
  );

  selectSport(sport: SportType): void {
    this.sport$.next(sport);
  }

  set(key: ThresholdKey, value: number | null): void {
    this.edits$.next({ ...this.edits$.value, [key]: value });
    this.save$.next('idle');
  }

  setCustom(id: string, value: number | null): void {
    const edits = this.edits$.value;
    this.edits$.next({ ...edits, custom: { ...edits.custom, [id]: value } });
    this.save$.next('idle');
  }

  revert(): void {
    this.edits$.next({});
  }

  save(draft: ThresholdDraft): void {
    this.save$.next('saving');
    this.auth
      .updateSettings(toSettings(draft))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.edits$.next({});
          this.save$.next('saved');
        },
        error: () => this.save$.next('idle'),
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
