import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { map, startWith } from 'rxjs/operators';
import { WorkoutExecutionService } from './services/workout-execution.service';
import { LiveDashboardComponent } from './components/pages/live-session/live-dashboard.component';
import { AppNavComponent } from './components/layout/app-nav/app-nav.component';
import { InstallBannerComponent } from './components/shared/install-banner/install-banner.component';
import { TrainingService } from './services/training.service';
import { Training } from './models/training.model';
import { combineLatest, defer, distinctUntilChanged, Observable } from 'rxjs';
import { filter } from 'rxjs/operators';
import { DeviceManagerComponent } from './components/shared/device-manager/device-manager.component';
import { SettingsComponent } from './components/layout/settings/settings.component';
import { BluetoothService } from './services/bluetooth.service';
import { AuthService } from './services/auth.service';
import { NotificationService } from './services/notification.service';
import { NotificationToastComponent } from './components/shared/notification-toast/notification-toast.component';
import { ErrorToastComponent } from './components/shared/error-toast/error-toast.component';
import { CguModalComponent } from './components/shared/cgu-modal/cgu-modal.component';
import { ConfirmDialogHostComponent } from './components/shared/confirm-dialog/confirm-dialog-host.component';
import { ConfirmDialogService } from './components/shared/confirm-dialog/confirm-dialog.service';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { initialLang } from './utils/locale.util';
import { ThemeService } from './services/theme.service';
import { ShellUiService } from './services/shell-ui.service';

/** Routes rendered without the app shell (sidebar / tab bar). */
const BARE_PATHS = ['', '/', '/login', '/oauth/authorize', '/privacy', '/onboarding'];
/** Path prefixes rendered without the app shell (OAuth callbacks). */
const BARE_PREFIXES = ['/auth/'];

function hasToken(): boolean {
  try {
    return !!localStorage.getItem('token');
  } catch {
    return false;
  }
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    LiveDashboardComponent,
    AppNavComponent,
    InstallBannerComponent,
    DeviceManagerComponent,
    SettingsComponent,
    NotificationToastComponent,
    ErrorToastComponent,
    CguModalComponent,
    ConfirmDialogHostComponent,
    TranslatePipe,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  selectedTraining$: Observable<Training | null>;
  showDeviceManager$: Observable<boolean>;
  showSettings$: Observable<boolean>;
  showChrome$: Observable<boolean>;
  /** The live dashboard as a global overlay, except on /active-session which renders it itself. */
  showLiveOverlay$: Observable<boolean>;
  needsCgu$: Observable<boolean>;
  readonly confirmPending$ = inject(ConfirmDialogService).current$.pipe(map(Boolean));
  readonly shellCovered = inject(ShellUiService).covered;

  private destroyRef = inject(DestroyRef);
  /** Created here so the theme also applies on pages without the shell (login, onboarding). */
  private readonly theme = inject(ThemeService);

  constructor(
    private trainingService: TrainingService,
    private executionService: WorkoutExecutionService,
    private bluetoothService: BluetoothService,
    private authService: AuthService,
    private notificationService: NotificationService,
    private translate: TranslateService,
    private router: Router,
  ) {
    this.showChrome$ = this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
      startWith(this.router.url),
      map((url) => {
        const path = url.split('#')[0].split('?')[0];
        // No app navigation for logged-out visitors or on the sign-in flow: every
        // destination in it requires an account.
        if (!hasToken()) return false;
        return !BARE_PATHS.includes(path) && !BARE_PREFIXES.some((p) => path.startsWith(p));
      }),
    );
    // The address is read when somebody starts listening: a late listener must not be told
    // where the app was when it started.
    const onLiveRoute$ = defer(() =>
      this.router.events.pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        map((e) => e.urlAfterRedirects),
        startWith(this.router.url),
        map((url) => url.startsWith('/active-session')),
      ),
    );
    this.showLiveOverlay$ = combineLatest([this.executionService.state$, onLiveRoute$]).pipe(
      map(([s, onLiveRoute]) => !onLiveRoute && (s.isActive || !!s.finalSummary)),
      distinctUntilChanged(),
    );
    this.selectedTraining$ = this.trainingService.selectedTraining$;
    this.showDeviceManager$ = this.bluetoothService.showDeviceManager$;
    this.showSettings$ = this.authService.showSettings$;
    this.needsCgu$ = this.authService.user$.pipe(
      map((u) => !!u?.needsCguAcceptance && !u.needsOnboarding),
    );

    // Same resolution as the LOCALE_ID provider in app.config.ts, so pipes and copy agree.
    const lang = initialLang();
    // Keep <html lang> in sync for screen readers and locale-aware formatting.
    translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((e) => (document.documentElement.lang = e.lang));
    translate.use(lang);
    document.documentElement.lang = lang;

    // Register for push once per signed-in user (profile edits re-emit user$ with the same id).
    this.authService.user$
      .pipe(
        filter((u) => u !== null),
        map((u) => u.id),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((userId) => {
        this.notificationService.requestPermissionAndRegisterToken();
        this.notificationService.syncTimeZone(userId);
      });
  }
}
