import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EventEmitter,
  inject,
  OnDestroy,
  OnInit,
  Output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { combineLatest, map, Observable } from 'rxjs';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../services/auth.service';
import { NolioSyncService } from '../../../services/nolio-sync.service';
import { NolioPersonalAppService } from '../../../services/nolio-personal-app.service';
import { PolarSyncService } from '../../../services/polar-sync.service';
import { SuuntoSyncService } from '../../../services/suunto-sync.service';
import { GarminSyncService } from '../../../services/garmin-sync.service';
import { CorosSyncService } from '../../../services/coros-sync.service';
import { WahooSyncService } from '../../../services/wahoo-sync.service';
import { IntegrationAvailabilityService } from '../../../services/integration-availability.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';
import { failureMessage } from '../../../utils/failure-message.util';
import { withOAuthState } from '../../../utils/oauth-state';
import { NolioPersonalAppComponent } from './nolio-personal-app/nolio-personal-app.component';
import { ConnectedAppRowComponent } from './connected-app-row/connected-app-row.component';
import {
  ConnectedAppImportComponent,
  ConnectedAppSwitchComponent,
} from './connected-app-options/connected-app-options.component';
import { ZwiftGuideComponent } from './zwift-guide/zwift-guide.component';
import { KeepFocusDirective } from '../keep-focus/keep-focus.directive';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { buildConnectedApps, countConnected } from './connected-apps.state';
import { openAuthPopup } from './auth-popup';

type UnlinkableProvider =
  'strava' | 'google' | 'garmin' | 'polar' | 'suunto' | 'coros' | 'wahoo' | 'zwift' | 'nolioWrite';
type SwitchSetting = 'garminAutoPush' | 'suuntoAutoPush' | 'wahooAutoPush' | 'nolioAutoSync';

const PROVIDER_LABELS: Record<UnlinkableProvider, string> = {
  strava: 'Strava',
  google: 'Google',
  garmin: 'Garmin',
  polar: 'Polar',
  suunto: 'Suunto',
  coros: 'COROS',
  wahoo: 'Wahoo',
  zwift: 'Zwift',
  nolioWrite: 'Nolio',
};

interface HistoryImportResult {
  newlyImported: number;
  skippedDuplicates: number;
  skippedErrors: number;
}

/**
 * Connected apps: providers grouped by what they are for (sign-in, watches, training platforms).
 * Providers the server is not configured for are shown as unavailable instead of offering a
 * Connect button that can only fail.
 */
@Component({
  selector: 'app-connected-apps-modal',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    ModalShellComponent,
    ConnectedAppRowComponent,
    ConnectedAppSwitchComponent,
    ConnectedAppImportComponent,
    NolioPersonalAppComponent,
    ZwiftGuideComponent,
    KeepFocusDirective,
  ],
  templateUrl: './connected-apps-modal.component.html',
  styleUrl: './connected-apps-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectedAppsModalComponent implements OnInit, OnDestroy {
  private authService = inject(AuthService);
  private nolioSync = inject(NolioSyncService);
  private nolioPersonalApp = inject(NolioPersonalAppService);
  private polarSync = inject(PolarSyncService);
  private suuntoSync = inject(SuuntoSyncService);
  private garminSync = inject(GarminSyncService);
  private corosSync = inject(CorosSyncService);
  private wahooSync = inject(WahooSyncService);
  private availability = inject(IntegrationAvailabilityService);
  private confirmDialog = inject(ConfirmDialogService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private toast = inject(ErrorToastService);

  @Output() closed = new EventEmitter<void>();

  readonly vm$ = combineLatest({
    user: this.authService.user$,
    availability: this.availability.availability$,
    nolioApp: this.nolioPersonalApp.app$,
  }).pipe(
    map(({ user, availability, nolioApp }) =>
      user
        ? {
            user,
            apps: buildConnectedApps(user, availability, nolioApp),
            connectedCount: countConnected(user),
          }
        : null,
    ),
  );

  polarImporting$ = this.polarSync.importing$;
  suuntoImporting$ = this.suuntoSync.importing$;
  corosImporting$ = this.corosSync.importing$;
  wahooImporting$ = this.wahooSync.importing$;
  readonly nolioForm = viewChild(NolioPersonalAppComponent);
  readonly unlinking = signal(false);
  /** The switch whose change is being saved. */
  readonly savingSwitch = signal<SwitchSetting | null>(null);

  private onLinkMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== 'ACCOUNT_LINKED') return;
    if (event.data.success) {
      this.authService.refreshUser();
      this.toast.show(
        this.translate.instant('AUTH_CALLBACK.LINKED', { provider: String(event.data.provider) }),
        'success',
      );
    } else if (event.data.error) {
      this.toast.show(String(event.data.error), 'error');
    }
  };

  ngOnInit(): void {
    window.addEventListener('message', this.onLinkMessage);
  }

  ngOnDestroy(): void {
    window.removeEventListener('message', this.onLinkMessage);
  }

  // ── Connect ────────────────────────────────────────────────────

  /**
   * Also reconnects: Strava's consent screen is forced so it asks again for every permission
   * (e.g. uploading rides) even when the athlete already authorised Koval.
   */
  connectStrava(): void {
    this.connect(this.authService.getStravaAuthUrl(), 'Strava', (url) =>
      withOAuthState(forceStravaConsent(url), 'link'),
    );
  }

  connectGoogle(): void {
    this.connect(this.authService.getGoogleAuthUrl(), 'Google', (url) =>
      withOAuthState(url, 'link'),
    );
  }

  connectGarmin(): void {
    this.connect(this.garminSync.getAuthUrl(), 'Garmin');
  }

  connectPolar(): void {
    this.connect(this.polarSync.getAuthUrl(), 'Polar');
  }

  connectCoros(): void {
    this.connect(this.corosSync.getAuthUrl(), 'COROS');
  }

  connectWahoo(): void {
    this.connect(this.wahooSync.getAuthUrl(), 'Wahoo');
  }

  connectSuunto(): void {
    this.connect(this.suuntoSync.getAuthUrl(), 'Suunto');
  }

  connectNolio(): void {
    this.connect(this.nolioSync.getAuthUrl(), 'Nolio');
  }

  /**
   * The popup is opened synchronously in the click handler, then pointed at the provider once
   * its URL arrives: opening it after the request would lose the user gesture and be blocked.
   */
  private connect(
    authUrl$: Observable<{ authUrl: string }>,
    label: string,
    decorate: (url: string) => string = (url) => url,
  ): void {
    const popup = openAuthPopup();
    authUrl$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ authUrl }) => {
        if (!popup.navigate(decorate(authUrl))) {
          this.toast.show(
            `${label}: ${this.translate.instant('SETTINGS.CONNECT_FAILED')}`,
            'error',
          );
        }
      },
      error: (err) => {
        popup.close();
        this.reportError(err, label);
      },
    });
  }

  // ── Unlink ─────────────────────────────────────────────────────

  async unlinkApp(provider: UnlinkableProvider): Promise<void> {
    const name = PROVIDER_LABELS[provider];
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('SETTINGS.UNLINK_CONFIRM_TITLE', { name }),
      message: this.translate.instant(
        provider === 'google'
          ? 'SETTINGS.UNLINK_GOOGLE_CONFIRM_MESSAGE'
          : provider === 'strava' || provider === 'garmin'
            ? 'SETTINGS.UNLINK_SIGN_IN_CONFIRM_MESSAGE'
            : 'SETTINGS.UNLINK_CONFIRM_MESSAGE',
        { name },
      ),
      confirmLabel: this.translate.instant('SETTINGS.BTN_UNLINK'),
      danger: true,
    });
    if (!confirmed) return;

    const disconnect: Record<UnlinkableProvider, () => Observable<unknown>> = {
      strava: () => this.authService.unlinkStrava(),
      google: () => this.authService.unlinkGoogle(),
      garmin: () => this.garminSync.disconnect(),
      polar: () => this.polarSync.disconnect(),
      suunto: () => this.suuntoSync.disconnect(),
      coros: () => this.corosSync.disconnect(),
      wahoo: () => this.wahooSync.disconnect(),
      zwift: () => this.authService.unlinkZwift(),
      nolioWrite: () => this.nolioSync.disconnectWrite(),
    };
    this.unlinking.set(true);
    disconnect[provider]()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.unlinking.set(false);
          this.toast.show(this.translate.instant('SETTINGS.UNLINKED_TOAST', { name }), 'success');
        },
        error: (err) => {
          this.unlinking.set(false);
          this.reportError(err, name);
        },
      });
  }

  // ── Settings switches ──────────────────────────────────────────

  toggleGarminAutoPush(enabled: boolean): void {
    this.saveSwitch('garminAutoPush', this.garminSync.setAutoPush(enabled), 'Garmin');
  }

  toggleSuuntoAutoPush(enabled: boolean): void {
    this.saveSwitch('suuntoAutoPush', this.suuntoSync.setAutoPush(enabled), 'Suunto');
  }

  toggleWahooAutoPush(enabled: boolean): void {
    this.saveSwitch('wahooAutoPush', this.wahooSync.setAutoPush(enabled), 'Wahoo');
  }

  toggleNolioAutoSync(enabled: boolean): void {
    this.saveSwitch('nolioAutoSync', this.nolioSync.setAutoSync(enabled), 'Nolio');
  }

  /** The switch shows the new value once the saved user comes back (see ConnectedAppSwitch). */
  private saveSwitch(setting: SwitchSetting, save$: Observable<unknown>, label: string): void {
    if (this.savingSwitch()) return;
    this.savingSwitch.set(setting);
    save$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.savingSwitch.set(null),
      error: (err) => {
        this.savingSwitch.set(null);
        this.reportError(err, label);
      },
    });
  }

  // ── History imports ────────────────────────────────────────────

  importCorosHistory(): void {
    this.importHistory(this.corosSync.importHistory(), 'COROS');
  }

  importWahooHistory(): void {
    this.importHistory(this.wahooSync.importHistory(), 'Wahoo');
  }

  importPolarHistory(): void {
    this.importHistory(this.polarSync.importHistory(), 'Polar');
  }

  importSuuntoHistory(): void {
    this.importHistory(this.suuntoSync.importHistory(), 'Suunto');
  }

  private importHistory(result$: Observable<HistoryImportResult>, label: string): void {
    result$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        const text = this.importSummary(r);
        this.toast.show(`${label}: ${text}`, r.skippedErrors > 0 ? 'warning' : 'success', 8000);
      },
      error: (err) => this.reportError(err, label),
    });
  }

  /** Only what there is to say: "0 already there, 0 failed" is noise. */
  private importSummary(r: HistoryImportResult): string {
    if (!r.newlyImported && !r.skippedErrors) {
      return this.translate.instant('SETTINGS.IMPORT_NOTHING_NEW') as string;
    }
    return (
      [
        ['SETTINGS.IMPORT_NEW', r.newlyImported],
        ['SETTINGS.IMPORT_KNOWN', r.skippedDuplicates],
        ['SETTINGS.IMPORT_FAILED', r.skippedErrors],
      ] as const
    )
      .filter(([, count]) => count > 0)
      .map(([key, count]) => this.translate.instant(key, { count }) as string)
      .join(' · ');
  }

  /** One toast that names the app, in place of the nameless one of the error interceptor. */
  private reportError(err: unknown, label: string): void {
    const reason = failureMessage(err, this.translate);
    const detail = (err as { error?: { detail?: string } | null } | null)?.error?.detail;
    this.toast.dismissMessage(reason);
    this.toast.show(`${label}: ${detail || reason}`, 'error');
  }
}

function forceStravaConsent(authUrl: string): string {
  const url = new URL(authUrl);
  url.searchParams.set('approval_prompt', 'force');
  return url.toString();
}
