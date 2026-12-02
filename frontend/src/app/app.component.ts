import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { map, startWith } from 'rxjs/operators';
import { ActiveSessionState, WorkoutExecutionService } from './services/workout-execution.service';
import { LiveDashboardComponent } from './components/pages/live-session/live-dashboard.component';
import { AppNavComponent } from './components/layout/app-nav/app-nav.component';
import { InstallBannerComponent } from './components/shared/install-banner/install-banner.component';
import { TrainingService } from './services/training.service';
import { Training } from './models/training.model';
import { Observable } from 'rxjs';
import { filter } from 'rxjs/operators';
import { DeviceManagerComponent } from './components/shared/device-manager/device-manager.component';
import { SettingsComponent } from './components/layout/settings/settings.component';
import { BluetoothService } from './services/bluetooth.service';
import { AuthService } from './services/auth.service';
import { NotificationService } from './services/notification.service';
import { NotificationToastComponent } from './components/shared/notification-toast/notification-toast.component';
import { ErrorToastComponent } from './components/shared/error-toast/error-toast.component';
import { CguModalComponent } from './components/shared/cgu-modal/cgu-modal.component';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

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
    TranslateModule,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  selectedTraining$: Observable<Training | null>;
  executionState$: Observable<ActiveSessionState>;
  showDeviceManager$: Observable<boolean>;
  showSettings$: Observable<boolean>;
  showChrome$: Observable<boolean>;

  private destroyRef = inject(DestroyRef);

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
        return path !== '/' && path !== '';
      }),
    );
    this.selectedTraining$ = this.trainingService.selectedTraining$;
    this.executionState$ = this.executionService.state$;
    this.showDeviceManager$ = this.bluetoothService.showDeviceManager$;
    this.showSettings$ = this.authService.showSettings$;

    const savedLang = localStorage.getItem('lang');
    const browserLang = navigator.language?.split('-')[0];
    const supportedLangs = ['en', 'fr'];
    const lang =
      (savedLang && supportedLangs.includes(savedLang) ? savedLang : null) ??
      (browserLang && supportedLangs.includes(browserLang) ? browserLang : null) ??
      'en';
    // Keep <html lang> in sync for screen readers and locale-aware formatting.
    translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((e) => (document.documentElement.lang = e.lang));
    translate.use(lang);
    document.documentElement.lang = lang;

    // Auto-register for push notifications when user logs in
    this.authService.user$
      .pipe(
        filter((u) => u !== null),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.notificationService.requestPermissionAndRegisterToken();
      });
  }
}
