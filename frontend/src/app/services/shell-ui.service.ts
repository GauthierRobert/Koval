import { Injectable, signal } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';

const COLLAPSED_KEY = 'koval.sidebar.collapsed';
const GROUPS_KEY = 'koval.sidebar.closedGroups';

function readClosedGroups(): string[] {
  try {
    const raw = localStorage.getItem(GROUPS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((g): g is string => typeof g === 'string') : [];
  } catch {
    return [];
  }
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * UI state of the application shell: desktop sidebar collapse, mobile
 * navigation drawer and the ⌘K command palette.
 */
@Injectable({ providedIn: 'root' })
export class ShellUiService {
  private readonly collapsedSubject = new BehaviorSubject<boolean>(readCollapsed());
  readonly sidebarCollapsed$ = this.collapsedSubject.asObservable();

  private readonly closedGroupsSubject = new BehaviorSubject<readonly string[]>(readClosedGroups());
  /** Sidebar sections the user folded away. */
  readonly closedGroups$ = this.closedGroupsSubject.asObservable();

  private readonly drawerSubject = new BehaviorSubject<boolean>(false);
  readonly mobileDrawerOpen$ = this.drawerSubject.asObservable();

  private readonly paletteSubject = new BehaviorSubject<boolean>(false);
  readonly paletteOpen$ = this.paletteSubject.asObservable();

  private readonly connectedAppsRequestSubject = new Subject<void>();
  /** Pages ask the shell to open the "Connected apps" dialog (it lives in the app nav). */
  readonly connectedAppsRequests$ = this.connectedAppsRequestSubject.asObservable();

  private readonly notificationPreferencesRequestSubject = new Subject<void>();
  /** Same for the notification preferences dialog. */
  readonly notificationPreferencesRequests$ =
    this.notificationPreferencesRequestSubject.asObservable();

  private readonly covers = new Set<object>();
  private readonly coveredState = signal(false);
  /**
   * A full-screen surface (the home-trainer ride) hides the shell: its links must not take
   * the keyboard focus and its shortcuts must not open what nobody can see.
   */
  readonly covered = this.coveredState.asReadonly();

  cover(by: object): void {
    this.covers.add(by);
    this.coveredState.set(true);
    this.closeDrawer();
    this.closePalette();
  }

  uncover(by: object): void {
    this.covers.delete(by);
    this.coveredState.set(this.covers.size > 0);
  }

  requestConnectedApps(): void {
    this.connectedAppsRequestSubject.next();
  }

  requestNotificationPreferences(): void {
    this.notificationPreferencesRequestSubject.next();
  }

  toggleSidebar(): void {
    const next = !this.collapsedSubject.value;
    this.collapsedSubject.next(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      /* storage unavailable — keep in-memory state only */
    }
  }

  toggleGroup(groupId: string): void {
    const current = this.closedGroupsSubject.value;
    const next = current.includes(groupId)
      ? current.filter((g) => g !== groupId)
      : [...current, groupId];
    this.closedGroupsSubject.next(next);
    try {
      localStorage.setItem(GROUPS_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable — keep in-memory state only */
    }
  }

  openDrawer(): void {
    this.drawerSubject.next(true);
  }

  closeDrawer(): void {
    if (this.drawerSubject.value) this.drawerSubject.next(false);
  }

  toggleDrawer(): void {
    this.drawerSubject.next(!this.drawerSubject.value);
  }

  openPalette(): void {
    this.drawerSubject.next(false);
    this.paletteSubject.next(true);
  }

  closePalette(): void {
    if (this.paletteSubject.value) this.paletteSubject.next(false);
  }

  togglePalette(): void {
    if (this.paletteSubject.value) this.closePalette();
    else this.openPalette();
  }
}
