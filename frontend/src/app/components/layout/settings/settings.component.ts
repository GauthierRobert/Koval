import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { ShellUiService } from '../../../services/shell-ui.service';
import {
  ColorSchemeMode,
  packPreview,
  ThemePack,
  ThemeService,
  THEME_PACKS,
} from '../../../services/theme.service';
import { ModalStackService } from '../../shared/modal-shell/modal-stack.service';
import { switchLanguage } from '../../../utils/locale.util';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { UiIconName } from '../../shared/icon/ui-icon.shapes';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';
import { RovingRadiosDirective } from '../../shared/roving-radios/roving-radios.directive';
import { SegmentedComponent, SegmentedOption } from '../../shared/segmented/segmented.component';

type Role = 'ATHLETE' | 'COACH';

/** What people look for in "Settings" but which lives in its own page or dialog. */
interface SettingsLink {
  icon: UiIconName;
  labelKey: string;
  hintKey: string;
  open: () => void;
}

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    ModalShellComponent,
    SegmentedComponent,
    IconComponent,
    RovingRadiosDirective,
  ],
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent {
  private readonly modals = inject(ModalStackService);
  private authService = inject(AuthService);
  private translateService = inject(TranslateService);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly router = inject(Router);
  private readonly shell = inject(ShellUiService);
  themeService = inject(ThemeService);

  readonly user$ = this.authService.user$;
  readonly currentLang = this.translateService.getCurrentLang() || 'en';
  readonly themePacks = THEME_PACKS;
  readonly packPreview = packPreview;
  readonly modes: readonly SegmentedOption<ColorSchemeMode>[] = [
    { value: 'dark', label: 'SETTINGS.THEME_DARK' },
    { value: 'light', label: 'SETTINGS.THEME_LIGHT' },
    { value: 'system', label: 'SETTINGS.THEME_SYSTEM' },
  ];
  /** Language names stay in their own language. */
  readonly languages: readonly SegmentedOption[] = [
    { value: 'en', label: 'English' },
    { value: 'fr', label: 'Français' },
  ];
  readonly roles: readonly SegmentedOption<Role>[] = [
    { value: 'ATHLETE', label: 'NAV.ROLE_ATHLETE' },
    { value: 'COACH', label: 'NAV.ROLE_COACH' },
  ];
  readonly links: readonly SettingsLink[] = [
    {
      icon: 'gauge',
      labelKey: 'NAV.THRESHOLDS',
      hintKey: 'SETTINGS.LINK_THRESHOLDS_HINT',
      open: () => this.goTo('/thresholds'),
    },
    {
      icon: 'link',
      labelKey: 'NAV.CONNECTED_APPS',
      hintKey: 'SETTINGS.LINK_APPS_HINT',
      open: () => this.leaveFor(() => this.shell.requestConnectedApps()),
    },
    {
      icon: 'bell',
      labelKey: 'NAV.NOTIFICATIONS',
      hintKey: 'SETTINGS.LINK_NOTIFICATIONS_HINT',
      open: () => this.leaveFor(() => this.shell.requestNotificationPreferences()),
    },
    {
      icon: 'sliders',
      labelKey: 'NAV.CONTEXT',
      hintKey: 'SETTINGS.LINK_CONTEXT_HINT',
      open: () => this.goTo('/context'),
    },
  ];
  readonly savingRole = signal(false);

  setPack(pack: ThemePack): void {
    this.themeService.setPack(pack);
  }

  setLang(lang: string): void {
    if (lang === this.currentLang) return;
    // Reloading with the dialog open would leave its history step: the next "back" would do nothing.
    this.close();
    void this.modals.whenSettled().then(() => switchLanguage(lang));
  }

  async setRole(role: Role): Promise<void> {
    // Going back to athlete hides the coaching pages: say so first.
    if (role === 'ATHLETE' && !(await this.confirmLeavingCoach())) return;
    this.savingRole.set(true);
    this.authService
      .changeRole(role)
      .pipe(finalize(() => this.savingRole.set(false)))
      .subscribe({
        next: () => {
          // The page behind may be one an athlete cannot open.
          if (role === 'ATHLETE') void this.router.navigateByUrl('/dashboard');
        },
        error: () => undefined, // reported by the error interceptor
      });
  }

  close(): void {
    this.authService.toggleSettings(false);
  }

  private confirmLeavingCoach(): Promise<boolean> {
    const t = (key: string): string => this.translateService.instant(key) as string;
    return this.confirm.ask({
      title: t('SETTINGS.ROLE_CONFIRM_TITLE'),
      message: t('SETTINGS.ROLE_CONFIRM_MESSAGE'),
      confirmLabel: t('SETTINGS.ROLE_CONFIRM_BTN'),
    });
  }

  private goTo(route: string): void {
    this.leaveFor(() => void this.router.navigateByUrl(route));
  }

  private leaveFor(action: () => void): void {
    this.close();
    action();
  }
}
