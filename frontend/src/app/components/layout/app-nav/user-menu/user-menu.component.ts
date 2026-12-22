import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  OutputEmitterRef,
  signal,
  viewChild,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { Router } from '@angular/router';
import { ModalStackService } from '../../../shared/modal-shell/modal-stack.service';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../../services/auth.service';
import { ShellUiService } from '../../../../services/shell-ui.service';
import { ThemeService } from '../../../../services/theme.service';
import { switchLanguage } from '../../../../utils/locale.util';
import { ACCOUNT_ITEMS } from '../nav-config';
import { NavIconComponent } from '../nav-icon.component';

const STEPS: Record<string, number | 'first' | 'last'> = {
  ArrowDown: 1,
  ArrowUp: -1,
  Home: 'first',
  End: 'last',
};

/** Account button at the foot of the sidebar and its menu (settings, account pages, log out). */
@Component({
  selector: 'app-user-menu',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe, NavIconComponent],
  templateUrl: './user-menu.component.html',
  styleUrl: './user-menu.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.is-collapsed]': 'collapsed()' },
})
export class UserMenuComponent {
  private readonly modals = inject(ModalStackService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly shell = inject(ShellUiService);
  private readonly theme = inject(ThemeService);
  private readonly translate = inject(TranslateService);

  readonly collapsed = input(false);
  readonly memberships = output<void>();
  readonly connectedApps = output<void>();

  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly menu = viewChild<ElementRef<HTMLElement>>('menu');

  readonly user$ = this.auth.user$;
  readonly scheme$ = this.theme.scheme$;
  readonly accountItems = ACCOUNT_ITEMS;
  readonly open = signal(false);

  initial(name: string | undefined | null): string {
    return (name || '?').trim().charAt(0).toUpperCase();
  }

  toggle(): void {
    this.open.update((open) => !open);
    if (this.open()) setTimeout(() => this.items()[0]?.focus());
  }

  close(): void {
    this.open.set(false);
  }

  /**
   * Closes the menu (and the mobile drawer it sits in), then runs the entry. The focus goes back
   * to the account button first: a dialog gives it back to what had it when it opened.
   */
  run(action: (() => void) | OutputEmitterRef<void>): void {
    this.close();
    this.trigger()?.nativeElement.focus();
    this.shell.closeDrawer();
    if (typeof action === 'function') action();
    else action.emit();
  }

  openSettings(): void {
    this.run(() => this.auth.toggleSettings(true));
  }

  goTo(route: string): void {
    this.run(() => void this.router.navigateByUrl(route));
  }

  logout(): void {
    this.run(() => void this.auth.logout());
  }

  toggleTheme(): void {
    this.theme.toggle();
  }

  toggleLanguage(): void {
    // Once the drawer has left the history, or the reload would keep its step.
    this.run(() => {
      void this.modals
        .whenSettled()
        .then(() => switchLanguage(this.translate.getCurrentLang() === 'fr' ? 'en' : 'fr'));
    });
  }

  onMenuKey(event: KeyboardEvent): void {
    if (event.key === 'Tab') {
      // The menu is one stop: Tab leaves it, from the account button.
      this.close();
      this.trigger()?.nativeElement.focus();
      return;
    }
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const items = this.items();
    const at = items.indexOf(event.target as HTMLElement);
    const n = items.length;
    items[step === 'first' ? 0 : step === 'last' ? n - 1 : (at + step + n) % n]?.focus();
  }

  @HostListener('keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (!this.open()) return;
    // Closes the menu only, not the drawer around it.
    event.preventDefault();
    this.close();
    this.trigger()?.nativeElement.focus();
  }

  private items(): HTMLElement[] {
    return [
      ...(this.menu()?.nativeElement.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
    ];
  }
}
