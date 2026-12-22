import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { CorosSyncService } from '../../../services/coros-sync.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { GarminSyncService } from '../../../services/garmin-sync.service';
import { NolioSyncService } from '../../../services/nolio-sync.service';
import { PolarSyncService } from '../../../services/polar-sync.service';
import { SuuntoSyncService } from '../../../services/suunto-sync.service';
import { WahooSyncService } from '../../../services/wahoo-sync.service';
import { failureMessage } from '../../../utils/failure-message.util';
import { withOAuthState } from '../../../utils/oauth-state';
import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';
import { openAuthPopup } from './auth-popup';
import {
  ConnectedAppProvider,
  PROVIDER_NAMES,
} from './connected-app-row/connected-app-row.component';
import type { ImportingApp, SendingApp } from './device-apps';

interface HistoryImportResult {
  newlyImported: number;
  skippedDuplicates: number;
  skippedErrors: number;
}

/**
 * What can be done with a connected app: connect, disconnect, send planned workouts, import the
 * past. Every outcome is said in a toast that names the app. Provided by the dialog, so a request
 * still under way is dropped with it.
 */
@Injectable()
export class ConnectedAppsActions {
  private readonly auth = inject(AuthService);
  private readonly garmin = inject(GarminSyncService);
  private readonly polar = inject(PolarSyncService);
  private readonly suunto = inject(SuuntoSyncService);
  private readonly coros = inject(CorosSyncService);
  private readonly wahoo = inject(WahooSyncService);
  private readonly nolio = inject(NolioSyncService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ErrorToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly disconnecting = signal(false);
  /** The app whose switch is being saved. */
  readonly savingSwitch = signal<SendingApp | null>(null);
  readonly importing$: Record<ImportingApp, Observable<boolean>> = {
    polar: this.polar.importing$,
    suunto: this.suunto.importing$,
    coros: this.coros.importing$,
    wahoo: this.wahoo.importing$,
  };

  /**
   * Also reconnects: Strava's consent screen is forced so it asks again for every permission
   * (e.g. uploading rides) even when the athlete already authorised Koval.
   *
   * The popup is opened synchronously in the click handler, then pointed at the provider once
   * its URL arrives: opening it after the request would lose the user gesture and be blocked.
   */
  connect(app: Exclude<ConnectedAppProvider, 'zwift'>): void {
    const authUrl: Record<typeof app, () => Observable<{ authUrl: string }>> = {
      strava: () => this.auth.getStravaAuthUrl(),
      google: () => this.auth.getGoogleAuthUrl(),
      garmin: () => this.garmin.getAuthUrl(),
      polar: () => this.polar.getAuthUrl(),
      coros: () => this.coros.getAuthUrl(),
      wahoo: () => this.wahoo.getAuthUrl(),
      suunto: () => this.suunto.getAuthUrl(),
      nolio: () => this.nolio.getAuthUrl(),
    };
    const popup = openAuthPopup();
    authUrl[app]()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ authUrl: url }) => {
          if (popup.navigate(signInUrl(app, url))) return;
          const text = this.translate.instant('SETTINGS.CONNECT_FAILED') as string;
          this.toast.show(`${PROVIDER_NAMES[app]}: ${text}`, 'error');
        },
        error: (err) => {
          popup.close();
          this.reportError(err, app);
        },
      });
  }

  async disconnect(app: ConnectedAppProvider): Promise<void> {
    const name = PROVIDER_NAMES[app];
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('SETTINGS.UNLINK_CONFIRM_TITLE', { name }),
      message: this.translate.instant(
        app === 'google'
          ? 'SETTINGS.UNLINK_GOOGLE_CONFIRM_MESSAGE'
          : app === 'strava' || app === 'garmin'
            ? 'SETTINGS.UNLINK_SIGN_IN_CONFIRM_MESSAGE'
            : 'SETTINGS.UNLINK_CONFIRM_MESSAGE',
        { name },
      ),
      confirmLabel: this.translate.instant('SETTINGS.BTN_UNLINK'),
      danger: true,
    });
    if (!confirmed) return;

    const request: Record<ConnectedAppProvider, () => Observable<unknown>> = {
      strava: () => this.auth.unlinkStrava(),
      google: () => this.auth.unlinkGoogle(),
      garmin: () => this.garmin.disconnect(),
      polar: () => this.polar.disconnect(),
      suunto: () => this.suunto.disconnect(),
      coros: () => this.coros.disconnect(),
      wahoo: () => this.wahoo.disconnect(),
      zwift: () => this.auth.unlinkZwift(),
      nolio: () => this.nolio.disconnectWrite(),
    };
    this.disconnecting.set(true);
    request[app]()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.disconnecting.set(false);
          this.toast.show(this.translate.instant('SETTINGS.UNLINKED_TOAST', { name }), 'success');
        },
        error: (err) => {
          this.disconnecting.set(false);
          this.reportError(err, app);
        },
      });
  }

  /** The switch shows the new value once the saved user comes back (see ConnectedAppSwitch). */
  setSwitch(app: SendingApp, on: boolean): void {
    if (this.savingSwitch()) return;
    const save: Record<SendingApp, () => Observable<unknown>> = {
      garmin: () => this.garmin.setAutoPush(on),
      suunto: () => this.suunto.setAutoPush(on),
      wahoo: () => this.wahoo.setAutoPush(on),
      nolio: () => this.nolio.setAutoSync(on),
    };
    this.savingSwitch.set(app);
    save[app]()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.savingSwitch.set(null),
        error: (err) => {
          this.savingSwitch.set(null);
          this.reportError(err, app);
        },
      });
  }

  importHistory(app: ImportingApp): void {
    const request: Record<ImportingApp, () => Observable<HistoryImportResult>> = {
      polar: () => this.polar.importHistory(),
      suunto: () => this.suunto.importHistory(),
      coros: () => this.coros.importHistory(),
      wahoo: () => this.wahoo.importHistory(),
    };
    request[app]()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          const text = `${PROVIDER_NAMES[app]}: ${this.importSummary(r)}`;
          this.toast.show(text, r.skippedErrors > 0 ? 'warning' : 'success', 8000);
        },
        error: (err) => this.reportError(err, app),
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
  private reportError(err: unknown, app: ConnectedAppProvider): void {
    const reason = failureMessage(err, this.translate);
    const detail = (err as { error?: { detail?: string } | null } | null)?.error?.detail;
    this.toast.dismissMessage(reason);
    this.toast.show(`${PROVIDER_NAMES[app]}: ${detail || reason}`, 'error');
  }
}

/** Strava and Google also sign in: the state says that this time it is to link the account. */
function signInUrl(app: ConnectedAppProvider, authUrl: string): string {
  if (app === 'google') return withOAuthState(authUrl, 'link');
  if (app !== 'strava') return authUrl;
  const url = new URL(authUrl);
  url.searchParams.set('approval_prompt', 'force');
  return withOAuthState(url.toString(), 'link');
}
