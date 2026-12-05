import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../services/auth.service';
import {
  ColorSchemeMode,
  ThemePack,
  ThemeService,
  THEME_PACKS,
} from '../../../services/theme.service';
import { ModalShellComponent } from '../../shared/modal-shell/modal-shell.component';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe, ModalShellComponent],
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent {
  private authService = inject(AuthService);
  private translateService = inject(TranslateService);
  themeService = inject(ThemeService);

  currentLang = this.translateService.getCurrentLang() || 'en';
  readonly themePacks = THEME_PACKS;
  readonly modes: readonly { value: ColorSchemeMode; labelKey: string }[] = [
    { value: 'dark', labelKey: 'SETTINGS.THEME_DARK' },
    { value: 'light', labelKey: 'SETTINGS.THEME_LIGHT' },
    { value: 'system', labelKey: 'SETTINGS.THEME_SYSTEM' },
  ];
  /** Language names stay in their own language. */
  readonly languages = [
    { code: 'en', label: 'English' },
    { code: 'fr', label: 'Français' },
  ] as const;

  setPack(pack: ThemePack): void {
    this.themeService.setPack(pack);
  }

  setLang(lang: string): void {
    this.currentLang = lang;
    this.translateService.use(lang);
    localStorage.setItem('lang', lang);
  }

  close(): void {
    this.authService.toggleSettings(false);
  }
}
