import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, distinctUntilChanged, filter, map, skip, startWith } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { ClubService } from '../../../services/club.service';
import { NotificationCenterService } from '../../../services/notification-center.service';
import { ResponsiveService } from '../../../services/responsive.service';
import { ShellUiService } from '../../../services/shell-ui.service';
import { MembershipsModalComponent } from '../../shared/memberships-modal/memberships-modal.component';
import { NotificationPreferencesComponent } from '../../shared/notification-preferences/notification-preferences.component';
import { NotificationCenterComponent } from '../../shared/notification-center/notification-center.component';
import { ConnectedAppsModalComponent } from '../../shared/connected-apps-modal/connected-apps-modal.component';
import { CloseOnEscapeDirective } from '../../shared/close-on-escape/close-on-escape.directive';
import { IconComponent } from '../../shared/icon/icon.component';
import { OpenFailedComponent } from '../../shared/open-failed/open-failed.component';
import { CommandPaletteComponent } from './command-palette.component';
import { NavIconComponent } from './nav-icon.component';
import { UserMenuComponent } from './user-menu/user-menu.component';
import { isOnRoute, mobileTabs, NAV_GROUPS, NavGroup, NavItem, navItemsFor } from './nav-config';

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
    A11yModule,
    CloseOnEscapeDirective,
    OpenFailedComponent,
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
    IconComponent,
    NavIconComponent,
    UserMenuComponent,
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
  private readonly sidenav = viewChild<ElementRef<HTMLElement>>('sidenav');

  readonly collapsed$ = this.shell.sidebarCollapsed$;
  readonly drawerOpen$ = this.shell.mobileDrawerOpen$;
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

  readonly tabs$ = this.authService.isCoach$.pipe(map(mobileTabs));

  private readonly path$ = this.router.events.pipe(
    filter((e): e is NavigationEnd => e instanceof NavigationEnd),
    map((e) => e.urlAfterRedirects),
    startWith(this.router.url),
    map((url) => url.split(/[?#]/)[0]),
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
    unread: this.unread$,
    tabs: this.tabs$,
    path: this.path$,
  }).pipe(
    map((vm) => ({
      ...vm,
      tabIds: new Set(vm.tabs.map((t) => t.id)),
      /** False when the page lives behind "More", which is then the lit tab. */
      onTabPage: vm.tabs.some((t) => isOnRoute(vm.path, t.route)),
    })),
  );

  readonly showMemberships = signal(false);
  readonly showNotifPrefs = signal(false);
  readonly showNotifCenter = signal(false);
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
        this.revealActiveItem();
      });

    // The drawer takes the focus when it opens, so keyboard and screen readers land in it.
    this.drawerOpen$
      .pipe(skip(1), filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => setTimeout(() => this.sidenav()?.nativeElement.focus()));

    this.shell.connectedAppsRequests$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.openConnectedApps());

    this.shell.notificationPreferencesRequests$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.showNotifPrefs.set(true));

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

  openNotifications(): void {
    this.shell.closeDrawer();
    // The panel refreshes the unread count itself when it opens.
    this.showNotifCenter.set(true);
  }

  openMemberships(): void {
    this.shell.closeDrawer();
    this.showMemberships.set(true);
  }

  openConnectedApps(): void {
    this.shell.closeDrawer();
    this.showConnectedApps.set(true);
  }

  /** On short screens the current page's entry may be scrolled out of the sidebar. */
  private revealActiveItem(): void {
    setTimeout(() =>
      this.sidenav()
        ?.nativeElement.querySelector('.nav-item.is-active')
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      // Hidden behind a full-screen ride: the palette would open where nobody sees it.
      if (this.shell.covered()) return;
      event.preventDefault();
      this.shell.togglePalette();
    }
  }
}
