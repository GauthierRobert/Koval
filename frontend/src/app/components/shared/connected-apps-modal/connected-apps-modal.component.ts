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
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { AuthService, User } from '../../../services/auth.service';
import { NolioSyncService } from '../../../services/nolio-sync.service';
import { PolarSyncService } from '../../../services/polar-sync.service';
import { SuuntoSyncService } from '../../../services/suunto-sync.service';
import { GarminSyncService } from '../../../services/garmin-sync.service';
import { CorosSyncService } from '../../../services/coros-sync.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { TranslatePipe } from '@ngx-translate/core';
import { environment } from '../../../../environments/environment';
import { withOAuthState } from '../../../utils/oauth-state';
import { NolioPersonalAppComponent } from './nolio-personal-app/nolio-personal-app.component';
import { ConnectedAppRowComponent } from './connected-app-row/connected-app-row.component';
import {
  ConnectedAppImportComponent,
  ConnectedAppSwitchComponent,
} from './connected-app-options/connected-app-options.component';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';

type UnlinkableProvider =
  'strava' | 'google' | 'garmin' | 'polar' | 'suunto' | 'coros' | 'zwift' | 'nolioWrite';

interface HistoryImportResult {
  newlyImported: number;
  skippedDuplicates: number;
  skippedErrors: number;
}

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
  ],
  templateUrl: './connected-apps-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectedAppsModalComponent implements OnInit, OnDestroy {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private nolioSync = inject(NolioSyncService);
  private polarSync = inject(PolarSyncService);
  private suuntoSync = inject(SuuntoSyncService);
  private garminSync = inject(GarminSyncService);
  private corosSync = inject(CorosSyncService);
  private destroyRef = inject(DestroyRef);
  private toast = inject(ErrorToastService);

  @Output() closed = new EventEmitter<void>();

  user$ = this.authService.user$;
  connectedCount$ = this.user$.pipe(map((user) => (user ? this.getConnectedCount(user) : 0)));
  polarImporting$ = this.polarSync.importing$;
  suuntoImporting$ = this.suuntoSync.importing$;
  corosImporting$ = this.corosSync.importing$;
  readonly unlinking = signal(false);

  private onLinkMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== 'ACCOUNT_LINKED') return;
    if (event.data.success) {
      this.authService.refreshUser();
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

  getConnectedCount(user: User): number {
    if (!user.linkedAccounts) return 0;
    return [
      user.linkedAccounts.strava,
      user.linkedAccounts.google,
      user.linkedAccounts.garmin,
      user.linkedAccounts.polar,
      user.linkedAccounts.suunto,
      user.linkedAccounts.coros,
      user.linkedAccounts.zwift,
      user.linkedAccounts.nolioWrite,
    ].filter(Boolean).length;
  }

  canUnlink(user: User, provider: 'strava' | 'google'): boolean {
    if (!user.linkedAccounts) return false;
    const other = provider === 'strava' ? 'google' : 'strava';
    return user.linkedAccounts[other] === true;
  }

  unlinkApp(provider: UnlinkableProvider): void {
    const disconnect: Record<UnlinkableProvider, () => Observable<unknown>> = {
      strava: () => this.authService.unlinkStrava(),
      google: () => this.authService.unlinkGoogle(),
      garmin: () => this.garminSync.disconnect(),
      polar: () => this.polarSync.disconnect(),
      suunto: () => this.suuntoSync.disconnect(),
      coros: () => this.corosSync.disconnect(),
      zwift: () => this.authService.unlinkZwift(),
      nolioWrite: () => this.nolioSync.disconnectWrite(),
    };
    this.unlinking.set(true);
    disconnect[provider]()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.unlinking.set(false),
        error: () => this.unlinking.set(false),
      });
  }

  connectStrava(): void {
    this.authService
      .getStravaAuthUrl()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ authUrl }) => {
        window.open(withOAuthState(authUrl, 'link'), '_blank', 'width=600,height=700');
      });
  }

  connectGoogle(): void {
    this.authService
      .getGoogleAuthUrl()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ authUrl }) => {
        window.open(withOAuthState(authUrl, 'link'), '_blank', 'width=600,height=700');
      });
  }

  connectGarmin(): void {
    this.openProviderAuth(this.garminSync.getAuthUrl(), 'Garmin');
  }

  connectCoros(): void {
    this.openProviderAuth(this.corosSync.getAuthUrl(), 'COROS');
  }

  connectPolar(): void {
    this.openProviderAuth(this.polarSync.getAuthUrl(), 'Polar');
  }

  connectSuunto(): void {
    this.openProviderAuth(this.suuntoSync.getAuthUrl(), 'Suunto');
  }

  importCorosHistory(): void {
    this.importHistory(this.corosSync.importHistory(), 'COROS');
  }

  importPolarHistory(): void {
    this.importHistory(this.polarSync.importHistory(), 'Polar');
  }

  importSuuntoHistory(): void {
    this.importHistory(this.suuntoSync.importHistory(), 'Suunto');
  }

  toggleSuuntoAutoPush(enabled: boolean): void {
    this.suuntoSync
      .setAutoPush(enabled)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: (err) => this.reportConnectError(err, 'Suunto auto-push') });
  }

  toggleGarminAutoPush(enabled: boolean): void {
    this.garminSync
      .setAutoPush(enabled)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: (err) => this.reportConnectError(err, 'Garmin auto-push') });
  }

  toggleZwiftAutoSync(enabled: boolean): void {
    this.http
      .put<unknown>(`${environment.apiUrl}/api/integration/zwift/auto-sync`, { enabled })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: () => this.authService.refreshUser() });
  }

  connectNolioWrite(): void {
    this.nolioSync
      .connectWrite()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: (err) => this.reportConnectError(err, 'Nolio') });
  }

  /** Opens the provider's OAuth page in a popup; it reports back through `ACCOUNT_LINKED`. */
  private openProviderAuth(authUrl$: Observable<{ authUrl: string }>, label: string): void {
    authUrl$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ authUrl }) => window.open(authUrl, '_blank', 'width=600,height=700'),
      error: (err) => this.reportConnectError(err, label),
    });
  }

  private importHistory(result$: Observable<HistoryImportResult>, label: string): void {
    result$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        const errors = `${r.skippedErrors} error${r.skippedErrors === 1 ? '' : 's'}`;
        const msg = `${label}: ${r.newlyImported} new, ${r.skippedDuplicates} duplicate, ${errors}`;
        this.toast.show(msg, 'success');
      },
      error: (err) => this.reportConnectError(err, `${label} import`),
    });
  }

  private reportConnectError(err: unknown, label: string): void {
    const e = err as { error?: { message?: string; detail?: string }; status?: number };
    const backendMessage = e?.error?.message || e?.error?.detail;
    const message = backendMessage
      ? `${label}: ${backendMessage}`
      : `${label}: connection failed (status ${e?.status ?? 'unknown'}).`;
    this.toast.show(message, 'error');
  }

  toggleNolioAutoSync(enabled: boolean): void {
    this.nolioSync.setAutoSync(enabled).pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }
}
