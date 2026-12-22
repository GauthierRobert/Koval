import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  OnDestroy,
  OnInit,
  Output,
  viewChild,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { combineLatest, map } from 'rxjs';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../services/auth.service';
import { NolioPersonalAppService } from '../../../services/nolio-personal-app.service';
import { IntegrationAvailabilityService } from '../../../services/integration-availability.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { NolioPersonalAppComponent } from './nolio-personal-app/nolio-personal-app.component';
import { ConnectedAppRowComponent } from './connected-app-row/connected-app-row.component';
import {
  ConnectedAppImportComponent,
  ConnectedAppSwitchComponent,
} from './connected-app-options/connected-app-options.component';
import { ZwiftGuideComponent } from './zwift-guide/zwift-guide.component';
import { KeepFocusDirective } from '../keep-focus/keep-focus.directive';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { ConnectedAppsActions } from './connected-apps.actions';
import { buildConnectedApps } from './connected-apps.state';
import { DEVICE_APPS } from './device-apps';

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
  providers: [ConnectedAppsActions],
  templateUrl: './connected-apps-modal.component.html',
  styleUrl: './connected-apps-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectedAppsModalComponent implements OnInit, OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly nolioPersonalApp = inject(NolioPersonalAppService);
  private readonly availability = inject(IntegrationAvailabilityService);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ErrorToastService);
  readonly actions = inject(ConnectedAppsActions);

  @Output() closed = new EventEmitter<void>();

  readonly devices = DEVICE_APPS;
  readonly nolioForm = viewChild(NolioPersonalAppComponent);

  readonly vm$ = combineLatest({
    user: this.authService.user$,
    availability: this.availability.availability$,
    nolioApp: this.nolioPersonalApp.app$,
  }).pipe(
    map(({ user, availability, nolioApp }) =>
      user ? { user, apps: buildConnectedApps(user, availability, nolioApp) } : null,
    ),
  );

  /** The sign-in window tells how it went. */
  private readonly onLinkMessage = (event: MessageEvent): void => {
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
}
