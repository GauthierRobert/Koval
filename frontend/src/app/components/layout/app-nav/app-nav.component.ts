import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, distinctUntilChanged, filter, map } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { ClubService } from '../../../services/club.service';
import { NotificationCenterService } from '../../../services/notification-center.service';
import { ResponsiveService } from '../../../services/responsive.service';
import { ShellUiService } from '../../../services/shell-ui.service';
import { ThemeService } from '../../../services/theme.service';
import { MembershipsModalComponent } from '../../shared/memberships-modal/memberships-modal.component';
import { NotificationPreferencesComponent } from '../../shared/notification-preferences/notification-preferences.component';
import { NotificationCenterComponent } from '../../shared/notification-center/notification-center.component';
import { ConnectedAppsModalComponent } from '../../shared/connected-apps-modal/connected-apps-modal.component';
import { CommandPaletteComponent } from './command-palette.component';
import { NavIconComponent } from './nav-icon.component';
import {
  ACCOUNT_ITEMS,
  mobileTabIds,
  NAV_GROUPS,
  NavGroup,
  NavItem,
  navItemsFor,
} from './nav-config';

interface RenderedGroup extends NavGroup {
  items: NavItem[];
}

const MAX_SIDEBAR_CLUBS = 4;

/**
 * Application shell navigation.
 *
 * - Desktop: collapsible left sidebar (grouped destinations, search, user menu).
 * - Mobile: compact header + bottom tab bar; the sidebar becomes a drawer
 *   opened from the "More" tab.
 */
@Component({
  selector: 'app-nav',
  standalone: true,
  imports: [
    AsyncPipe,
    NgTemplateOutlet,
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
    NavIconComponent,
    CommandPaletteComponent,
    MembershipsModalComponent,
    NotificationPreferencesComponent,
    NotificationCenterComponent,
    ConnectedAppsModalComponent,
  ],
  templateUrl: './app-nav.component.html',
  styleUrl: './app-nav.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppNavComponent {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly clubService = inject(ClubService);
  private readonly notificationCenter = inject(NotificationCenterService);
  readonly shell = inject(ShellUiService);
  readonly themeService = inject(ThemeService);

  readonly user$ = this.authService.user$;
  readonly collapsed$ = this.shell.sidebarCollapsed$;
  readonly drawerOpen$ = this.shell.mobileDrawerOpen$;
  readonly scheme$ = this.themeService.scheme$;
  readonly unread$ = this.notificationCenter.unreadCount$;
  readonly isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

  readonly groups$ = this.authService.isCoach$.pipe(
    map((isCoach) => {
      const items = navItemsFor(isCoach);
      return NAV_GROUPS.filter((g) => !g.coachOnly || isCoach)
        .map<RenderedGroup>((g) => ({ ...g, items: items.filter((i) => i.group === g.id) }))
        .filter((g) => g.items.length > 0);
    }),
  );

  readonly accountItems = ACCOUNT_ITEMS;

  readonly tabs$ = this.authService.isCoach$.pipe(
    map((isCoach) => {
      const items = navItemsFor(isCoach);
      const hasBluetooth = typeof navigator !== 'undefined' && 'bluetooth' in navigator;
      return mobileTabIds(hasBluetooth)
        .map((id) => items.find((i) => i.id === id))
        .filter((i): i is NavItem => !!i);
    }),
  );

  readonly clubs$ = this.clubService.userClubs$.pipe(
    map((clubs) => (clubs ?? []).slice(0, MAX_SIDEBAR_CLUBS)),
  );

  readonly vm$ = combineLatest({
    groups: this.groups$,
    clubs: this.clubs$,
    collapsed: this.collapsed$,
    closedGroups: this.shell.closedGroups$,
    drawerOpen: this.drawerOpen$,
  });

  readonly userMenuOpen = signal(false);
  showMemberships = false;
  showNotifPrefs = false;
  showNotifCenter = false;
  readonly showConnectedApps = signal(false);

  constructor() {
    this.authService.user$
      .pipe(
        filter((u) => !!u),
        // Profile edits re-emit the user: only a new sign-in reloads the shell's data.
        map((u) => u!.id),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.notificationCenter.refreshUnreadCount();
        this.clubService.loadUserClubs();
      });

    // Close transient navigation chrome on every navigation.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.shell.closeDrawer();
        this.userMenuOpen.set(false);
      });

    this.shell.connectedAppsRequests$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.openConnectedApps());

    // Leaving the mobile breakpoint must never leave the drawer open.
    inject(ResponsiveService)
      .isMobile$.pipe(
        filter((m) => !m),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.shell.closeDrawer());
  }

  /** Accessible name for the bell: "Notifications" or "Notifications, 3 unread". */
  notificationsLabel(unread: number): string {
    const base = this.translate.instant('NAV.NOTIFICATIONS');
    return unread > 0
      ? this.translate.instant('NAV.NOTIFICATIONS_UNREAD', { label: base, count: unread })
      : base;
  }

  initial(name: string | undefined | null): string {
    return (name || '?').trim().charAt(0).toUpperCase();
  }

  toggleUserMenu(event: Event): void {
    event.stopPropagation();
    this.userMenuOpen.update((open) => !open);
  }

  closeUserMenu(): void {
    this.userMenuOpen.set(false);
  }

  openNotifications(): void {
    this.shell.closeDrawer();
    // The panel refreshes the unread count itself when it opens.
    this.showNotifCenter = true;
  }

  openSettings(): void {
    this.closeMenus();
    this.authService.toggleSettings();
  }

  openMemberships(): void {
    this.closeMenus();
    this.showMemberships = true;
  }

  openConnectedApps(): void {
    this.closeMenus();
    this.showConnectedApps.set(true);
  }

  goTo(route: string): void {
    this.closeMenus();
    this.router.navigateByUrl(route);
  }

  toggleTheme(): void {
    this.themeService.toggle();
  }

  toggleLanguage(): void {
    const next = (this.translate.getCurrentLang() || 'en') === 'en' ? 'fr' : 'en';
    try {
      localStorage.setItem('lang', next);
    } catch {
      /* ignore */
    }
    // Angular's LOCALE_ID (date/number pipes) is fixed at bootstrap, so reload to apply the
    // new language everywhere consistently instead of mixing English dates with French copy.
    window.location.reload();
  }

  currentLang(): string {
    return (this.translate.getCurrentLang() || 'en').toUpperCase();
  }

  logout(): void {
    this.closeMenus();
    this.authService.logout();
  }

  private closeMenus(): void {
    this.userMenuOpen.set(false);
    this.shell.closeDrawer();
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      // Hidden behind a full-screen ride: the palette would open where nobody sees it.
      if (this.shell.covered()) return;
      event.preventDefault();
      this.shell.togglePalette();
      return;
    }
    if (event.key === 'Escape') {
      this.userMenuOpen.set(false);
      this.shell.closeDrawer();
    }
  }
}
